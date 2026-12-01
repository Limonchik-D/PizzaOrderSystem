using Npgsql;
using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;

namespace PizzaOrderSystem.Data;

public sealed partial class PizzaRepository
{
    private const string PizzaColumns = """
        p.id,p.sku,p.name,p.description,p.ingredients,p.category,p.dietarytag,p.basepriceeur,p.prepminutes,
        p.calorieskcal,p.isavailable,p.photourl,
        ARRAY(SELECT pi.ingredientid FROM pizzaingredients pi WHERE pi.pizzaid=p.id ORDER BY pi.ingredientid),
        ARRAY(SELECT ps.sizeid FROM pizzasizemap ps WHERE ps.pizzaid=p.id ORDER BY ps.sizeid)
        """;

    public async Task<List<PizzaDto>> GetMenuAsync(bool includeHidden, string? category, string? search,
        int? sizeId, int? ingredientId, CancellationToken ct)
    {
        var terms = new List<string>();
        var parameters = new List<(string, object?)>();
        if (!includeHidden) terms.Add("p.isavailable");
        if (Input.Optional(category, 50, "Категория") is { } cat && cat != "Все")
        {
            terms.Add("p.category = @category");
            parameters.Add(("category", cat));
        }
        if (Input.Optional(search, 80, "Поиск") is { } q)
        {
            terms.Add("(p.name ILIKE @search OR p.ingredients ILIKE @search)");
            parameters.Add(("search", "%" + q.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_") + "%"));
        }
        if (sizeId.HasValue)
        {
            terms.Add("EXISTS (SELECT 1 FROM pizzasizemap ps WHERE ps.pizzaid=p.id AND ps.sizeid=@size)");
            parameters.Add(("size", sizeId.Value));
        }
        if (ingredientId.HasValue)
        {
            terms.Add("EXISTS (SELECT 1 FROM pizzaingredients pi WHERE pi.pizzaid=p.id AND pi.ingredientid=@ingredient)");
            parameters.Add(("ingredient", ingredientId.Value));
        }
        var where = terms.Count == 0 ? "" : "WHERE " + string.Join(" AND ", terms);
        await using var cmd = Query($"SELECT {PizzaColumns} FROM pizzas p {where} ORDER BY p.id", parameters.ToArray());
        return await ReadAsync(cmd, ReadPizza, ct);
    }

    private static PizzaDto ReadPizza(NpgsqlDataReader r) => new(r.GetInt32(0), r.GetString(1), r.GetString(2),
        r.GetString(3), r.GetString(4), r.GetString(5), r.GetString(6), r.GetDecimal(7), r.GetInt32(8), r.GetInt32(9),
        r.GetBoolean(10), r.GetString(11), r.GetFieldValue<int[]>(12), r.GetFieldValue<int[]>(13));

    public async Task<List<PizzaSizeDto>> GetSizesAsync(CancellationToken ct)
    {
        await using var cmd = Query("SELECT id,code,label,diametercm,weightgrams,pricemultiplier FROM pizzasizes ORDER BY id");
        return await ReadAsync(cmd, r => new PizzaSizeDto(r.GetInt32(0), r.GetString(1), r.GetString(2),
            r.GetInt32(3), r.GetInt32(4), r.GetDecimal(5)), ct);
    }

    public async Task<List<IngredientDto>> GetIngredientsAsync(bool all, CancellationToken ct)
    {
        await using var cmd = Query("SELECT id,name,priceeur,isextra,isactive FROM ingredients WHERE @all OR isactive ORDER BY name", ("all", all));
        return await ReadAsync(cmd, ReadIngredient, ct);
    }

    private static IngredientDto ReadIngredient(NpgsqlDataReader r) =>
        new(r.GetInt32(0), r.GetString(1), r.GetDecimal(2), r.GetBoolean(3), r.GetBoolean(4));

    public async Task<IngredientDto?> SaveIngredientAsync(int? id, IngredientRequest request, CancellationToken ct)
    {
        if (request.PriceEur is < 0 or > 100 || request.PriceEur != OrderPricing.Money(request.PriceEur))
            throw new BusinessException("Введите цену ингредиента от €0 до €100 с точностью до цента.");
        var name = Input.Required(request.Name, 90, "Ингредиент");
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        if (id.HasValue)
        {
            // Use the same lock order as checkout: pizza rows before the ingredient.
            await using var pizzaLocks = Command(tx, """
                SELECT p.id FROM pizzas p JOIN pizzaingredients pi ON pi.pizzaid=p.id
                WHERE pi.ingredientid=@id ORDER BY p.id FOR UPDATE OF p
                """, ("id", id));
            await pizzaLocks.ExecuteNonQueryAsync(ct);
        }
        var sql = id.HasValue
            ? "UPDATE ingredients SET name=@name,priceeur=@price,isextra=@extra,isactive=@active WHERE id=@id"
            : "INSERT INTO ingredients(name,priceeur,isextra,isactive) VALUES (@name,@price,@extra,@active)";
        await using var cmd = Command(tx, sql + " RETURNING id,name,priceeur,isextra,isactive",
            ("id", id), ("name", name), ("price", request.PriceEur),
            ("extra", request.IsExtra), ("active", request.IsActive));
        var ingredient = (await ReadAsync(cmd, ReadIngredient, ct)).SingleOrDefault();
        if (ingredient is null) return null;
        if (id.HasValue)
        {
            await using var update = Command(tx, """
                WITH recipes AS (
                    SELECT pi.pizzaid,string_agg(i.name,', ' ORDER BY i.id) AS description
                    FROM pizzaingredients pi JOIN ingredients i ON i.id=pi.ingredientid
                    WHERE pi.pizzaid IN (SELECT pizzaid FROM pizzaingredients WHERE ingredientid=@id)
                    GROUP BY pi.pizzaid
                )
                UPDATE pizzas p SET ingredients=recipes.description FROM recipes WHERE p.id=recipes.pizzaid
                """, ("id", id));
            try { await update.ExecuteNonQueryAsync(ct); }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.StringDataRightTruncation)
            {
                throw new BusinessException("Новое название не помещается в описание состава пиццы.");
            }
        }
        await tx.CommitAsync(ct);
        return ingredient;
    }

    public async Task<PizzaDto?> SavePizzaAsync(int? id, CreatePizzaRequest request, CancellationToken ct)
    {
        if (request.BasePriceEur is <= 0 or > 500 || request.BasePriceEur != OrderPricing.Money(request.BasePriceEur)
            || request.PrepMinutes is < 1 or > 120 || request.CaloriesKcal is < 1 or > 5000)
            throw new BusinessException("Проверьте цену, время приготовления и калорийность.");
        var name = Input.Required(request.Name, 100, "Название");
        var description = Input.Required(request.Description, 500, "Описание");
        var category = Input.Required(request.Category, 50, "Категория");
        var tag = Input.Required(request.DietaryTag, 50, "Метка");
        var photo = Input.Optional(request.PhotoUrl, 200, "Фото");
        if (photo is not null && (!photo.StartsWith("/images/", StringComparison.Ordinal)
            || Path.GetFileName(photo) != photo[8..] || photo.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('/' or '.' or '-' or '_'))
            || !File.Exists(Path.Combine(environment.WebRootPath, "images", Path.GetFileName(photo)))))
            throw new BusinessException("Выберите фотографию из каталога приложения.");

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var ids = request.IngredientIds;
        if (ids is null)
        {
            var list = (Input.Required(request.Ingredients, 500, "Ингредиенты"))
                .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            if (list.Length is < 1 or > 20 || list.Any(i => i.Length > 90))
                throw new BusinessException("Добавьте от 1 до 20 ингредиентов через запятую.");
            await using var insert = Command(tx, """
                INSERT INTO ingredients(name,priceeur,isextra) SELECT unnest(@list),0,false ON CONFLICT DO NOTHING
                """, ("list", list));
            await insert.ExecuteNonQueryAsync(ct);
            await using var lookup = Command(tx, """
                SELECT id FROM ingredients WHERE lower(name) IN (SELECT lower(unnest(@list)))
                """, ("list", list));
            ids = (await ReadAsync(lookup, r => r.GetInt32(0), ct)).ToArray();
        }
        ids = ids.Distinct().ToArray();
        if (ids.Length is < 1 or > 20) throw new BusinessException("Выберите от 1 до 20 ингредиентов.");
        await using var names = Command(tx, "SELECT name FROM ingredients WHERE id=ANY(@ids) ORDER BY id", ("ids", ids));
        var selected = await ReadAsync(names, r => r.GetString(0), ct);
        if (selected.Count != ids.Length) throw new BusinessException("Один из ингредиентов отсутствует.");
        var ingredients = Input.Required(string.Join(", ", selected), 500, "Ингредиенты");
        var sql = id.HasValue ? """
            UPDATE pizzas SET name=@name,description=@description,ingredients=@ingredients,category=@category,
            dietarytag=@tag,basepriceeur=@price,prepminutes=@prep,calorieskcal=@calories,photourl=coalesce(@photo,photourl)
            WHERE id=@id RETURNING id
            """ : """
            INSERT INTO pizzas(sku,name,description,ingredients,category,dietarytag,basepriceeur,prepminutes,calorieskcal,photourl)
            VALUES ('PZ-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)), @name,@description,@ingredients,
            @category,@tag,@price,@prep,@calories,coalesce(@photo,'/images/pizza-house.webp')) RETURNING id
            """;
        await using var save = Command(tx, sql, ("id", id), ("name", name), ("description", description),
            ("ingredients", ingredients), ("category", category), ("tag", tag), ("price", request.BasePriceEur),
            ("prep", request.PrepMinutes), ("calories", request.CaloriesKcal), ("photo", photo));
        if (await save.ExecuteScalarAsync(ct) is not int pizzaId) return null;

        await using var mapping = Command(tx, """
            DELETE FROM pizzaingredients WHERE pizzaid=@pid;
            INSERT INTO pizzaingredients(pizzaid,ingredientid) SELECT @pid,unnest(@ids)
            """, ("pid", pizzaId), ("ids", ids));
        await mapping.ExecuteNonQueryAsync(ct);
        if (id is null)
        {
            await using var sizes = Command(tx, "INSERT INTO pizzasizemap(pizzaid,sizeid) SELECT @id,id FROM pizzasizes", ("id", pizzaId));
            await sizes.ExecuteNonQueryAsync(ct);
        }
        await using var read = Command(tx, $"SELECT {PizzaColumns} FROM pizzas p WHERE p.id=@id", ("id", pizzaId));
        var pizza = (await ReadAsync(read, ReadPizza, ct)).Single();
        await tx.CommitAsync(ct);
        return pizza;
    }

    public async Task<bool> SetPizzaAvailabilityAsync(int id, bool? available, CancellationToken ct)
    {
        await using var cmd = Query("""
            UPDATE pizzas SET isavailable=coalesce(@active,NOT isavailable) WHERE id=@id
            """, ("active", available), ("id", id));
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    public async Task<List<PromotionDto>> GetPromotionsAsync(bool all, CancellationToken ct)
    {
        await using var cmd = Query("""
            SELECT id,badge,title,subtitle,promocode,validuntil,targetcategory,isactive,discountpercent
            FROM promotions WHERE @all OR (isactive AND validuntil>=current_date) ORDER BY id
            """, ("all", all));
        return await ReadAsync(cmd, ReadPromotion, ct);
    }

    private static PromotionDto ReadPromotion(NpgsqlDataReader r) => new(r.GetInt32(0), r.GetString(1),
        r.GetString(2), r.GetString(3), TextOrNull(r, 4), r.GetFieldValue<DateOnly>(5).ToString("yyyy-MM-dd"),
        TextOrNull(r, 6), r.GetBoolean(7), r.GetDecimal(8));

    public async Task<int> NotifyPromotionAsync(int id, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var offer = Command(tx, """
            SELECT id,badge,title,subtitle,promocode,validuntil,targetcategory,isactive,discountpercent
            FROM promotions WHERE id=@id AND isactive AND validuntil>=current_date FOR SHARE
            """, ("id", id));
        var promotion = (await ReadAsync(offer, ReadPromotion, ct)).SingleOrDefault()
            ?? throw new BusinessException("Выберите активную акцию с действующим сроком.");
        var publicUrl = (config["Crosta:PublicUrl"] ?? "").TrimEnd('/');
        var code = promotion.PromoCode is null ? "" : $"\nПромокод: {promotion.PromoCode}";
        await using var enqueue = Command(tx, """
            WITH latest_contact AS (
                SELECT DISTINCT ON (email) email,marketingoptin FROM customers ORDER BY email,id DESC
            ),
            recipients AS (
                INSERT INTO promotiondeliveries(promotionid,email)
                SELECT @id,email FROM latest_contact WHERE marketingoptin
                ON CONFLICT DO NOTHING RETURNING email
            )
            INSERT INTO mailoutbox(recipient,subject,body)
            SELECT email,@subject,@body FROM recipients
            """, ("id", id), ("subject", $"CROSTA · {promotion.Title}"),
            ("body", $"{promotion.Subtitle}{code}\nДействует до {promotion.ValidUntil}.\n{publicUrl}/"));
        var count = await enqueue.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
        return count;
    }

    public async Task<PromotionDto?> SavePromotionAsync(int? id, PromotionRequest request, CancellationToken ct)
    {
        var code = Input.PromoCode(request.PromoCode);
        if (request.DiscountPercent is < 0 or > 100 || request.DiscountPercent != OrderPricing.Money(request.DiscountPercent)
            || (code is null) != (request.DiscountPercent == 0) || request.ValidUntil.Year is < 2000 or > 2100)
            throw new BusinessException("Укажите срок действия и промокод со скидкой от 0,01% до 100% или новость без скидки.");
        var sql = id.HasValue ? """
            UPDATE promotions SET badge=@badge,title=@title,subtitle=@subtitle,promocode=@code,validuntil=@until,
            targetcategory=@category,isactive=@active,discountpercent=@discount WHERE id=@id
            """ : """
            INSERT INTO promotions(badge,title,subtitle,promocode,validuntil,targetcategory,isactive,discountpercent)
            VALUES (@badge,@title,@subtitle,@code,@until,@category,@active,@discount)
            """;
        await using var cmd = Query(sql + """
             RETURNING id,badge,title,subtitle,promocode,validuntil,targetcategory,isactive,discountpercent
            """, ("id", id), ("badge", Input.Required(request.Badge, 40, "Метка")),
            ("title", Input.Required(request.Title, 100, "Заголовок")), ("subtitle", Input.Required(request.Subtitle, 250, "Описание")),
            ("code", code), ("until", request.ValidUntil), ("category", Input.Optional(request.TargetCategory, 50, "Категория")),
            ("active", request.IsActive), ("discount", request.DiscountPercent));
        return (await ReadAsync(cmd, ReadPromotion, ct)).SingleOrDefault();
    }
}
