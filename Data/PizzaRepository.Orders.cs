using System.Security.Cryptography;
using System.Text.Json;
using Npgsql;
using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;

namespace PizzaOrderSystem.Data;

public sealed partial class PizzaRepository
{
    private const string OrderColumns = """
        o.id,o.ordernumber,o.userid,c.fullname,c.phone,c.email,c.deliveryaddress,c.gdprconsentaccepted,c.marketingoptin,
        o.status,o.paymentmethod,o.netsubtotaleur,o.vatamounteur,o.deliveryfeeeur,o.bonusspenteur,o.bonusearnedeur,
        o.totaleur,o.customercomment,o.createdatutc,o.updatedatutc,o.deliverymethod,o.discountamount,o.promocode,o.etaminutes
        """;
    private static OrderDetailDto ReadOrder(NpgsqlDataReader r) => new(r.GetInt32(0), r.GetString(1), IntOrNull(r, 2),
        r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6), r.GetBoolean(7), r.GetBoolean(8),
        r.GetString(9), r.GetString(10), r.GetDecimal(11), r.GetDecimal(12), r.GetDecimal(13), r.GetDecimal(14),
        r.GetDecimal(15), r.GetDecimal(16), TextOrNull(r, 17), Utc(r, 18), Utc(r, 19), [], [], r.GetString(20),
        r.GetDecimal(21), TextOrNull(r, 22), r.GetInt32(23));

    public Task<List<OrderDetailDto>> GetOrdersAsync(string? status, int? userId, CancellationToken ct)
        => ReadOrdersAsync("""
            WHERE (@status::text IS NULL OR o.status=@status) AND (@uid::integer IS NULL OR o.userid=@uid)
            ORDER BY o.id DESC LIMIT 100
            """, ct, ("status", status is null or "All" ? null : status), ("uid", userId));

    public async Task<OrderDetailDto?> GetOrderAsync(string orderNumber, CancellationToken ct)
    {
        var rows = await ReadOrdersAsync("WHERE o.ordernumber=@number", ct, ("number", NormalizeNumber(orderNumber)));
        return rows.SingleOrDefault();
    }

    private static string NormalizeNumber(string number) => Input.Required(number, 32, "Номер заказа").ToUpperInvariant();

    private async Task<List<OrderDetailDto>> ReadOrdersAsync(string filter, CancellationToken ct,
        params (string, object?)[] args)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        await using var cmd = Command(tx, $"SELECT {OrderColumns} FROM orders o JOIN customers c ON c.id=o.customerid {filter}", args);
        var orders = await ReadAsync(cmd, ReadOrder, ct);
        if (orders.Count == 0) return orders;
        var byOrder = orders.ToDictionary(order => order.Id);
        var ids = byOrder.Keys.ToArray();

        await using var items = Command(tx, """
            SELECT oi.orderid,oi.id,oi.pizzaid,oi.pizzaname,s.code,s.label,oi.quantity,oi.unitpriceeur,oi.linetotaleur,
                   i.ingredientid,i.ingredientname,i.isremoved,i.priceeur
            FROM orderitems oi JOIN pizzasizes s ON s.id=oi.sizeid
            LEFT JOIN orderitemingredients i ON i.orderitemid=oi.id
            WHERE oi.orderid=ANY(@ids) ORDER BY oi.id,i.ingredientid
            """, ("ids", ids));
        await using (var row = await items.ExecuteReaderAsync(ct))
        {
            OrderItemDetailDto? item = null;
            while (await row.ReadAsync(ct))
            {
                var itemId = row.GetInt32(1);
                if (item?.Id != itemId)
                {
                    item = new(itemId, row.GetInt32(2), row.GetString(3), row.GetString(4), row.GetString(5),
                        row.GetInt32(6), row.GetDecimal(7), row.GetDecimal(8), []);
                    byOrder[row.GetInt32(0)].Items.Add(item);
                }
                if (!row.IsDBNull(9))
                    item.Ingredients.Add(new(row.GetInt32(9), row.GetString(10), row.GetBoolean(11), row.GetDecimal(12)));
            }
        }

        await using var history = Command(tx, """
            SELECT orderid,id,status,note,changedbyrole,changedatutc
            FROM orderstatushistory WHERE orderid=ANY(@ids) ORDER BY id
            """, ("ids", ids));
        await using (var row = await history.ExecuteReaderAsync(ct))
        {
            while (await row.ReadAsync(ct))
                byOrder[row.GetInt32(0)].History.Add(new(row.GetInt32(1), row.GetString(2), row.GetString(3), row.GetString(4), Utc(row, 5)));
        }
        await tx.CommitAsync(ct);
        return orders;
    }

    private record CatalogLine(int PizzaId, int SizeId, string Name, string Category, int PreparationMinutes,
        decimal BasePrice, decimal Multiplier, int[] BaseIngredients);
    private record CartLine(CatalogLine Catalog, int Quantity, decimal Price, List<OrderIngredientDto> Ingredients)
    {
        public decimal Total => Quantity * Price;
    }

    public async Task<(OrderDetailDto Order, bool Created)> CreateOrderAsync(CreateOrderRequest request, CancellationToken ct)
    {
        if (!request.GdprConsentAccepted) throw new BusinessException("Подтвердите согласие на обработку данных заказа.");
        var name = Input.Required(request.CustomerName, 100, "Имя");
        var phone = Input.Phone(request.CustomerPhone);
        var email = Input.Email(request.CustomerEmail);
        var method = request.DeliveryMethod switch
        {
            "Delivery" => "Delivery", "Pickup" => "Pickup", _ => throw new BusinessException("Выберите способ получения.")
        };
        var address = method == "Delivery" ? Input.Required(request.DeliveryAddress, 250, "Адрес доставки") : "";
        var payment = request.PaymentMethod is "CardOnline" or "WalletOnline" or "CashOnDelivery" or "CardOnDelivery"
            ? request.PaymentMethod : throw new BusinessException("Выберите способ оплаты.");
        var comment = Input.Optional(request.CustomerComment, 500, "Комментарий");
        var promoCode = Input.PromoCode(request.PromoCode);
        var basket = Input.OrderLines(request.Items);
        var number = $"ORD-{DateTime.UtcNow.Year}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(10))}";

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        string? fingerprint = null;
        if (request.CheckoutKey is Guid checkoutKey)
        {
            fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request)));
            await using var gate = Command(tx, "SELECT pg_advisory_xact_lock(hashtextextended(@key,0))", ("key", checkoutKey.ToString()));
            await gate.ExecuteNonQueryAsync(ct);
            await using var existing = Command(tx, """
                SELECT ordernumber,checkoutfingerprint FROM orders WHERE checkoutkey=@key
                """, ("key", checkoutKey));
            var previous = (await ReadAsync(existing, r => (Number: r.GetString(0), Fingerprint: r.GetString(1)), ct)).SingleOrDefault();
            if (previous.Number is not null)
            {
                if (previous.Fingerprint != fingerprint)
                    throw new BusinessException("Корзина изменилась. Подтвердите обновлённый заказ.");
                await tx.CommitAsync(ct);
                await connection.CloseAsync();
                return ((await GetOrderAsync(previous.Number, ct))!, false);
            }
        }
        var balance = 0m;
        if (request.UserId is int memberId)
        {
            await using var member = Command(tx, "SELECT bonusbalance FROM users WHERE id=@id AND role='Customer' AND isactive FOR UPDATE",
                ("id", memberId));
            if (await member.ExecuteScalarAsync(ct) is not decimal memberBalance)
                throw new BusinessException("Для заказа войдите как клиент или оформите его без входа.");
            balance = memberBalance;
        }

        var lines = await ReadCartAsync(tx, basket, ct);
        var gross = lines.Sum(line => line.Total);
        var eligibleGross = 0m;
        var percent = 0m;
        if (promoCode is not null)
        {
            await using var promo = Command(tx, """
                SELECT targetcategory,discountpercent FROM promotions
                WHERE upper(promocode)=@code AND isactive AND validuntil>=current_date FOR SHARE
                """, ("code", promoCode));
            var discounts = await ReadAsync(promo, r => (Category: TextOrNull(r, 0), Percent: r.GetDecimal(1)), ct);
            if (discounts.Count == 0) throw new BusinessException("Промокод недействителен или срок его действия закончился.");
            var rule = discounts[0];
            eligibleGross = lines.Where(line => rule.Category is null || line.Catalog.Category == rule.Category).Sum(line => line.Total);
            if (eligibleGross == 0) throw new BusinessException("Промокод не применяется к пиццам в корзине.");
            percent = rule.Percent;
        }
        var amounts = OrderPricing.Calculate(gross, eligibleGross, percent, method == "Pickup",
            request.UserId.HasValue, balance, request.BonusToSpend);
        var eta = lines.Max(line => line.Catalog.PreparationMinutes) + (method == "Delivery" ? 20 : 5);

        await using var insert = Command(tx, """
            WITH customer AS (
                INSERT INTO customers(fullname,phone,email,deliveryaddress,gdprconsentaccepted,marketingoptin)
                VALUES (@name,@phone,@email,@address,true,@marketing) RETURNING id
            )
            INSERT INTO orders(ordernumber,customerid,userid,status,deliverymethod,paymentmethod,netsubtotaleur,vatamounteur,
                deliveryfeeeur,discountamount,promocode,bonusspenteur,bonusearnedeur,totaleur,customercomment,etaminutes,
                checkoutkey,checkoutfingerprint)
            SELECT @number,id,@uid,'New',@method,@payment,@net,@vat,@delivery,@discount,@promo,@spent,@earned,@total,@comment,@eta,
                @key,@fingerprint
            FROM customer RETURNING id
            """, ("name", name), ("phone", phone), ("email", email), ("address", address), ("marketing", request.MarketingOptIn),
            ("number", number), ("uid", request.UserId), ("method", method), ("payment", payment), ("net", amounts.Net),
            ("vat", amounts.Vat), ("delivery", amounts.Delivery), ("discount", amounts.Discount), ("promo", promoCode),
            ("spent", amounts.BonusSpent), ("earned", amounts.BonusEarned), ("total", amounts.Total), ("comment", comment), ("eta", eta),
            ("key", request.CheckoutKey), ("fingerprint", fingerprint));
        var id = (int)(await insert.ExecuteScalarAsync(ct))!;
        await SaveCartAsync(tx, id, lines, ct);
        await WriteStatusAsync(tx, id, "New", "Заказ оформлен", "Customer", ct);
        if (request.UserId is int userId && amounts.BonusSpent > 0)
            await ChangeBalanceAsync(tx, userId, number, "Redemption", -amounts.BonusSpent, "Оплата бонусами", ct);

        var online = payment is "CardOnline" or "WalletOnline" ? "\nОнлайн-оплата прошла в демонстрационном режиме." : "";
        await QueueMailAsync(tx, email, "CROSTA · Заказ принят",
            $"Заказ {number}. К оплате €{amounts.Total:F2}. Ориентир — {eta} мин.{online}\n{TrackingLink(number)}", ct);
        await tx.CommitAsync(ct);
        await connection.CloseAsync();
        return ((await GetOrderAsync(number, ct))!, true);
    }

    private static async Task<List<CartLine>> ReadCartAsync(NpgsqlTransaction tx, CreateOrderItemRequest[] basket, CancellationToken ct)
    {
        await using var cmd = Command(tx, """
            SELECT p.id,s.id,p.name,p.category,p.prepminutes,p.basepriceeur,s.pricemultiplier,
                   ARRAY(SELECT pi.ingredientid FROM pizzaingredients pi WHERE pi.pizzaid=p.id)
            FROM pizzas p JOIN pizzasizemap ps ON ps.pizzaid=p.id JOIN pizzasizes s ON s.id=ps.sizeid
            WHERE p.isavailable AND p.id=ANY(@pizzaids) AND s.id=ANY(@sizeids) FOR SHARE OF p,s
            """, ("pizzaids", basket.Select(line => line.PizzaId).Distinct().ToArray()),
            ("sizeids", basket.Select(line => line.SizeId).Distinct().ToArray()));
        var catalog = (await ReadAsync(cmd, r => new CatalogLine(r.GetInt32(0), r.GetInt32(1), r.GetString(2), r.GetString(3),
            r.GetInt32(4), r.GetDecimal(5), r.GetDecimal(6), r.GetFieldValue<int[]>(7)), ct))
            .ToDictionary(line => (line.PizzaId, line.SizeId));

        await using var ingredientCmd = Command(tx, """
            SELECT id,name,priceeur,isextra,isactive FROM ingredients WHERE id=ANY(@ids) FOR SHARE
            """, ("ids", basket.SelectMany(line => line.ExtraIngredientIds!.Concat(line.RemovedIngredientIds!)).Distinct().ToArray()));
        var ingredients = (await ReadAsync(ingredientCmd, ReadIngredient, ct)).ToDictionary(i => i.Id);
        var computed = new List<CartLine>(basket.Length);
        foreach (var item in basket)
        {
            if (!catalog.TryGetValue((item.PizzaId, item.SizeId), out var line))
                throw new BusinessException("Пицца или её размер больше недоступны. Проверьте корзину.");
            var custom = new List<OrderIngredientDto>();
            foreach (var ingredientId in item.ExtraIngredientIds!)
            {
                if (!ingredients.TryGetValue(ingredientId, out var ingredient) || !ingredient.IsActive || !ingredient.IsExtra)
                    throw new BusinessException("Одна из добавок больше недоступна.");
                custom.Add(new(ingredient.Id, ingredient.Name, false, ingredient.PriceEur));
            }
            foreach (var ingredientId in item.RemovedIngredientIds!)
            {
                if (!line.BaseIngredients.Contains(ingredientId) || !ingredients.TryGetValue(ingredientId, out var ingredient))
                    throw new BusinessException("Указанный ингредиент отсутствует в составе пиццы.");
                custom.Add(new(ingredient.Id, ingredient.Name, true, 0m));
            }
            computed.Add(new(line, item.Quantity, OrderPricing.Unit(line.BasePrice, line.Multiplier, custom.Sum(i => i.PriceEur)), custom));
        }
        return computed;
    }

    private static async Task SaveCartAsync(NpgsqlTransaction tx, int id, List<CartLine> lines, CancellationToken ct)
    {
        await using var batch = new NpgsqlBatch(tx.Connection, tx);
        foreach (var line in lines)
        {
            var cmd = new NpgsqlBatchCommand("""
                WITH item AS (
                    INSERT INTO orderitems(orderid,pizzaid,sizeid,pizzaname,quantity,unitpriceeur,linetotaleur)
                    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
                )
                INSERT INTO orderitemingredients(orderitemid,ingredientid,ingredientname,isremoved,priceeur)
                SELECT item.id, payload.* FROM item
                CROSS JOIN unnest($8::integer[],$9::text[],$10::boolean[],$11::numeric[]) AS payload
                """);
            cmd.Parameters.Add(new() { Value = id });
            cmd.Parameters.Add(new() { Value = line.Catalog.PizzaId });
            cmd.Parameters.Add(new() { Value = line.Catalog.SizeId });
            cmd.Parameters.Add(new() { Value = line.Catalog.Name });
            cmd.Parameters.Add(new() { Value = line.Quantity });
            cmd.Parameters.Add(new() { Value = line.Price });
            cmd.Parameters.Add(new() { Value = line.Total });
            cmd.Parameters.Add(new() { Value = line.Ingredients.Select(i => i.Id).ToArray() });
            cmd.Parameters.Add(new() { Value = line.Ingredients.Select(i => i.Name).ToArray() });
            cmd.Parameters.Add(new() { Value = line.Ingredients.Select(i => i.IsRemoved).ToArray() });
            cmd.Parameters.Add(new() { Value = line.Ingredients.Select(i => i.PriceEur).ToArray() });
            batch.BatchCommands.Add(cmd);
        }
        await batch.ExecuteNonQueryAsync(ct);
    }

    public async Task<OrderDetailDto?> ChangeOrderAsync(int? orderId, string? number, string? status, string? note, string role,
        int? actorId, string? guestEmail, CancellationToken ct)
    {
        var customer = role == "Customer";
        if (customer) number = NormalizeNumber(number ?? "");
        else note = Input.Optional(note, 250, "Примечание к статусу");
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var condition = customer ? "o.ordernumber=@number" : "o.id=@id";
        await using var cmd = Command(tx, $"""
            SELECT {OrderColumns} FROM orders o JOIN customers c ON o.customerid=c.id
            WHERE {condition} FOR UPDATE OF o
            """, ("number", number), ("id", orderId));
        var order = (await ReadAsync(cmd, ReadOrder, ct)).SingleOrDefault();
        if (order is null) return null;
        if (customer && (order.UserId is int owner ? owner != actorId
            : !string.Equals(order.CustomerEmail, guestEmail, StringComparison.OrdinalIgnoreCase))) return null;
        if (!OrderPricing.CanTransition(order.Status, status, order.DeliveryMethod == "Pickup"))
            throw new BusinessException("На текущем этапе этот переход недоступен.");

        await using var update = Command(tx, """
            UPDATE orders SET status=@status,updatedatutc=now(),
            assignedstaffid=coalesce(@staff,assignedstaffid) WHERE id=@id
            """, ("status", status), ("id", order.Id), ("staff", customer ? null : actorId));
        await update.ExecuteNonQueryAsync(ct);
        var label = OrderPricing.NextStatusLabel(status!);
        await WriteStatusAsync(tx, order.Id, status!, note ?? label, role, ct);
        if (order.UserId is int member)
        {
            if (status == "Cancelled" && order.BonusSpentEur > 0)
                await ChangeBalanceAsync(tx, member, order.OrderNumber, "Refund", order.BonusSpentEur, "Возврат при отмене", ct);
            if (status == "Delivered" && order.BonusEarnedEur > 0)
                await ChangeBalanceAsync(tx, member, order.OrderNumber, "Accrual", order.BonusEarnedEur, "Бонусы за выполненный заказ", ct);
        }
        await QueueMailAsync(tx, order.CustomerEmail, $"CROSTA · {label}",
            $"Заказ {order.OrderNumber}. Статус: {label}.\n{TrackingLink(order.OrderNumber)}", ct);
        await tx.CommitAsync(ct);
        await connection.CloseAsync();
        return await GetOrderAsync(order.OrderNumber, ct);
    }

    private static async Task WriteStatusAsync(NpgsqlTransaction tx, int id, string status, string note, string role, CancellationToken ct)
    {
        await using var cmd = Command(tx, """
            INSERT INTO orderstatushistory(orderid,status,note,changedbyrole) VALUES (@id,@status,@note,@role)
            """, ("id", id), ("status", status), ("note", note), ("role", role));
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task ChangeBalanceAsync(NpgsqlTransaction tx, int userId, string number, string type, decimal delta,
        string description, CancellationToken ct)
    {
        await using var cmd = Command(tx, "UPDATE users SET bonusbalance=bonusbalance+@delta WHERE id=@id",
            ("delta", delta), ("id", userId));
        await cmd.ExecuteNonQueryAsync(ct);
        await WriteBonusAsync(tx, userId, number, type, delta, description, ct);
    }

    private static async Task WriteBonusAsync(NpgsqlTransaction tx, int userId, string? number, string type, decimal delta,
        string description, CancellationToken ct)
    {
        await using var cmd = Command(tx, """
            INSERT INTO bonustransactions(userid,ordernumber,type,deltaamount,description) VALUES (@id,@number,@type,@delta,@desc)
            """, ("id", userId), ("number", number), ("type", type), ("delta", delta), ("desc", description));
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private string TrackingLink(string number) => $"{(config["Crosta:PublicUrl"] ?? "").TrimEnd('/')}/#track={number}";
}
