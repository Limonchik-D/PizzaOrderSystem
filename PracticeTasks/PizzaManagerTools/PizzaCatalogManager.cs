using System.Globalization;

namespace PizzaManagerTools;

public sealed class PizzaCatalogManager
{
    private readonly List<PizzaItem?> _pizzas;
    private readonly string _logPath;

    public PizzaCatalogManager(string? logPath = null, List<PizzaItem?>? initialItems = null)
    {
        _logPath = string.IsNullOrWhiteSpace(logPath)
            ? Path.Combine("logs", "pizza-manager.log")
            : logPath;
        _pizzas = initialItems ?? new List<PizzaItem?>();
    }

    public IReadOnlyList<PizzaItem?> Items => _pizzas;

    public static bool TryParsePrice(string? raw, out decimal price)
    {
        price = 0;
        var trimmed = raw?.Trim();
        if (string.IsNullOrEmpty(trimmed))
            return false;

        var normalized = trimmed.Replace(',', '.');
        return decimal.TryParse(normalized, NumberStyles.Number, CultureInfo.InvariantCulture, out price)
            && price > 0m
            && price <= 500m;
    }

    public bool AddPizza(string? rawName, string? rawPrice, TextWriter output, int prepMinutes = 15)
    {
        var name = rawName?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(name))
        {
            output.WriteLine("Ошибка: название пиццы не может быть пустым.");
            Log("Отклонено добавление пиццы: пустое название.");
            return false;
        }

        if (!TryParsePrice(rawPrice, out var price))
        {
            output.WriteLine("Ошибка: введите положительную цену в евро (от 0,01 до 500,00).");
            Log($"Отклонено добавление пиццы «{name}»: некорректная цена «{rawPrice}».");
            return false;
        }

        var item = new PizzaItem(name, decimal.Round(price, 2, MidpointRounding.AwayFromZero), prepMinutes);
        _pizzas.Add(item);
        output.WriteLine($"Добавлена пицца: {item.Name} — €{item.PriceEur.ToString("F2", CultureInfo.GetCultureInfo("ru-RU"))}");
        Log($"Добавлена пицца: {item.Name}, цена €{item.PriceEur:F2}");
        return true;
    }

    public int ShowPizzas(TextWriter output)
    {
        if (_pizzas.Count == 0)
        {
            output.WriteLine("Список пицц пуст.");
            return 0;
        }

        var shown = 0;
        foreach (var pizza in _pizzas)
        {
            if (pizza is null) continue;
            pizza.PrintInfo(output);
            shown++;
        }

        if (shown == 0)
            output.WriteLine("Список пицц пуст.");

        return shown;
    }

    public int SearchPizzas(string? rawSearch, TextWriter output)
    {
        var search = rawSearch?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(search))
        {
            output.WriteLine("Ошибка: введите строку для поиска.");
            Log("Поиск отклонён: пустой запрос.");
            return 0;
        }

        var matches = 0;
        foreach (var pizza in _pizzas)
        {
            if (pizza is null || string.IsNullOrWhiteSpace(pizza.Name)) continue;
            if (pizza.Name.Contains(search, StringComparison.OrdinalIgnoreCase))
            {
                if (matches == 0)
                    output.WriteLine("Найденные позиции:");
                pizza.PrintInfo(output);
                matches++;
            }
        }

        if (matches == 0)
            output.WriteLine("Подходящая пицца не найдена.");

        Log($"Поиск по запросу «{search}»: найдено {matches}.");
        return matches;
    }

    public decimal? CalculateAveragePrice(TextWriter output)
    {
        decimal sum = 0;
        var count = 0;

        foreach (var pizza in _pizzas)
        {
            if (pizza is null) continue;
            sum += pizza.PriceEur;
            count++;
        }

        if (count == 0)
        {
            output.WriteLine("Нет пицц для вычисления средней цены.");
            Log("Расчёт средней цены: список пицц пуст.");
            return null;
        }

        var average = decimal.Round(sum / count, 2, MidpointRounding.AwayFromZero);
        output.WriteLine($"Средняя цена: €{average.ToString("F2", CultureInfo.GetCultureInfo("ru-RU"))}");
        Log($"Рассчитана средняя цена ({count} поз.): €{average:F2}");
        return average;
    }

    public void Log(string message, TextWriter? warningOutput = null)
    {
        try
        {
            var dir = Path.GetDirectoryName(_logPath);
            if (!string.IsNullOrEmpty(dir))
                Directory.CreateDirectory(dir);

            File.AppendAllText(_logPath, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} | {message}{Environment.NewLine}");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            (warningOutput ?? Console.Out).WriteLine("Предупреждение: не удалось записать лог.");
        }
    }
}
