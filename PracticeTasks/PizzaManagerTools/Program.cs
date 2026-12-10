using System.Text;

namespace PizzaManagerTools;

internal static class Program
{
    private static void Main()
    {
        TryEnableUtf8Console();

        var manager = new PizzaCatalogManager();
        manager.Log("Запуск модуля управления меню пиццерии CROSTA.");

        while (true)
        {
            Console.WriteLine();
            Console.WriteLine("=== CROSTA · Менеджер позиций меню ===");
            Console.WriteLine("1 - Добавить пиццу");
            Console.WriteLine("2 - Показать список пицц");
            Console.WriteLine("3 - Поиск пиццы по названию");
            Console.WriteLine("4 - Средняя цена пицц");
            Console.WriteLine("0 - Выход");
            Console.Write("Выберите пункт меню: ");

            var rawChoice = Console.ReadLine();
            if (rawChoice is null)
            {
                manager.Log("Завершение работы: достигнут конец входного потока.");
                break;
            }

            rawChoice = rawChoice.Trim().Trim('\uFEFF');
            if (!int.TryParse(rawChoice, out var choice))
            {
                Console.WriteLine("Ошибка: введите номер пункта меню от 0 до 4.");
                manager.Log($"Некорректный пункт меню: «{rawChoice}».");
                continue;
            }

            switch (choice)
            {
                case 1:
                    Console.Write("Введите название пиццы: ");
                    var name = Console.ReadLine();
                    Console.Write("Введите цену пиццы (€): ");
                    var priceInput = Console.ReadLine();
                    manager.AddPizza(name, priceInput, Console.Out);
                    break;

                case 2:
                    manager.ShowPizzas(Console.Out);
                    break;

                case 3:
                    Console.Write("Введите название или часть названия: ");
                    var query = Console.ReadLine();
                    manager.SearchPizzas(query, Console.Out);
                    break;

                case 4:
                    manager.CalculateAveragePrice(Console.Out);
                    break;

                case 0:
                    Console.WriteLine("Выход из программы.");
                    manager.Log("Штатный выход пользователя из программы.");
                    return;

                default:
                    Console.WriteLine("Ошибка: неизвестный пункт меню. Допустимы значения 0–4.");
                    manager.Log($"Неизвестный пункт меню: {choice}.");
                    break;
            }
        }
    }

    private static void TryEnableUtf8Console()
    {
        try
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.InputEncoding = Encoding.UTF8;
        }
        catch (IOException)
        {
        }
    }
}
