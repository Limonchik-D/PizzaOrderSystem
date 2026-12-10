using System.Globalization;

namespace PizzaManagerTools;

public class PizzaItem
{
    public string Name { get; set; }
    public decimal PriceEur { get; set; }
    public int PrepMinutes { get; set; }

    public PizzaItem(string name, decimal priceEur, int prepMinutes = 15)
    {
        Name = name;
        PriceEur = priceEur;
        PrepMinutes = prepMinutes;
    }

    public void PrintInfo() => PrintInfo(Console.Out);

    public void PrintInfo(TextWriter output)
    {
        var formatted = PriceEur.ToString("F2", CultureInfo.GetCultureInfo("ru-RU"));
        output.WriteLine($"Пицца: {Name} — €{formatted} ({PrepMinutes} мин)");
    }
}
