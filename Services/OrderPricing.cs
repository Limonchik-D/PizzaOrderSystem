using System.Net.Mail;
using PizzaOrderSystem.Models;

namespace PizzaOrderSystem.Services;

public static class OrderPricing
{
    public static decimal Money(decimal amount) => Math.Round(amount, 2, MidpointRounding.AwayFromZero);
    public static decimal Unit(decimal basePrice, decimal multiplier, decimal extras) => Money(basePrice * multiplier + extras);

    public static OrderAmounts Calculate(decimal items, decimal eligibleForPromo, decimal promoPercent, bool pickup,
        bool member, decimal balance, decimal requestedBonus)
    {
        var discount = Money(eligibleForPromo * promoPercent / 100m);
        var discounted = items - discount;
        var maximum = member ? Math.Min(balance, Money(discounted * 0.30m)) : 0m;
        if (requestedBonus < 0 || requestedBonus != Money(requestedBonus) || requestedBonus > maximum)
            throw new BusinessException($"Можно списать до €{maximum:F2} бонусов.");

        var delivery = pickup || items >= 25m ? 0m : 2.50m;
        var net = Money(discounted / 1.10m);
        var cashback = member ? Money((discounted - requestedBonus) * 0.05m) : 0m;
        return new(net, discounted - net, delivery, discount, requestedBonus, cashback,
            discounted - requestedBonus + delivery);
    }

    public static string NextStatusLabel(string status) => status switch
    {
        "New" => "Принят", "Preparing" => "Готовится", "Baking" => "В печи",
        "ReadyForPickup" => "Готов к выдаче", "OutForDelivery" => "В пути",
        "Delivered" => "Выполнен", "Cancelled" => "Отменён", _ => status
    };

    public static bool CanTransition(string from, string? to, bool pickup) => (from, to) switch
    {
        ("New", "Preparing" or "Cancelled") => true,
        ("Preparing", "Baking" or "Cancelled") => true,
        ("Baking", "ReadyForPickup") => pickup,
        ("Baking", "OutForDelivery") => !pickup,
        ("ReadyForPickup" or "OutForDelivery", "Delivered") => true,
        _ => false
    };
}

public record OrderAmounts(decimal Net, decimal Vat, decimal Delivery, decimal Discount, decimal BonusSpent,
    decimal BonusEarned, decimal Total);

public static class Input
{
    public static string Required(string? value, int max, string label)
        => Optional(value, max, label) ?? throw new BusinessException($"Заполните поле «{label}».");

    public static string? Optional(string? value, int max, string label)
    {
        value = value?.Trim();
        if (value is not null && (value.Length > max || value.Contains('\0')))
            throw new BusinessException($"Проверьте поле «{label}». Максимум {max} символов.");
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }

    public static string Email(string? value)
    {
        var email = Required(value, 254, "Email");
        if (!MailAddress.TryCreate(email, out var address) || address.Address != email || !email.Contains('.'))
            throw new BusinessException("Укажите корректный email.");
        return email.ToLowerInvariant();
    }

    public static string Phone(string? value)
    {
        var phone = Required(value, 32, "Телефон");
        if (phone.Any(c => !char.IsAsciiDigit(c) && c is not (' ' or '+' or '-' or '(' or ')')))
            throw new BusinessException("Укажите корректный телефон.");
        var digits = string.Concat(phone.Where(char.IsAsciiDigit));
        if (digits.Length is < 7 or > 15)
            throw new BusinessException("Телефон должен содержать от 7 до 15 цифр.");
        return phone.StartsWith('+') ? "+" + digits : digits;
    }

    public static string Password(string? value)
    {
        if (value is null || value.Length is < 8 or > 128 || string.IsNullOrWhiteSpace(value) || value.Contains('\0'))
            throw new BusinessException("Пароль должен содержать от 8 до 128 символов.");
        return value;
    }

    public static string? PromoCode(string? value)
    {
        var code = Optional(value, 24, "Промокод")?.ToUpperInvariant();
        if (code is not null && code.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-'))
            throw new BusinessException("В промокоде допустимы латинские буквы, цифры и дефис.");
        return code;
    }

    public static CreateOrderItemRequest[] OrderLines(List<CreateOrderItemRequest?>? items)
    {
        if (items is null || items.Count is < 1 or > 30)
            throw new BusinessException("Добавьте от 1 до 30 позиций в корзину.");
        var lines = new CreateOrderItemRequest[items.Count];
        for (var i = 0; i < items.Count; i++)
        {
            var line = items[i];
            if (line is null || line.PizzaId < 1 || line.SizeId < 1 || line.Quantity is < 1 or > 20)
                throw new BusinessException("Проверьте размер и количество пицц. От 1 до 20 штук на позицию.");
            var extras = line.ExtraIngredientIds ?? [];
            var removed = line.RemovedIngredientIds ?? [];
            if (extras.Length > 20 || removed.Length > 20 || extras.Any(id => id < 1) || removed.Any(id => id < 1)
                || extras.Distinct().Count() != extras.Length || removed.Distinct().Count() != removed.Length
                || extras.Intersect(removed).Any())
                throw new BusinessException("Проверьте выбранные ингредиенты.");
            lines[i] = line with { ExtraIngredientIds = extras, RemovedIngredientIds = removed };
        }
        return lines;
    }
}
