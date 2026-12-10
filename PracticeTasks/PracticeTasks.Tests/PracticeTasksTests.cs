using System.IO;
using PizzaManagerTools;
using Point2DWinForms;
using StringDigitTasksWinForms;
using Xunit;

namespace PracticeTasks.Tests;

public class PracticeTasksTests
{
    [Fact]
    public void Task16_11_OddDigits_Sample749138_MatchesReport()
    {
        var result = StringDigitLogic.AnalyzeOddDigits("749138");
        Assert.True(result.IsValid);
        Assert.Equal(4, result.OddCount);
        Assert.Equal(9, result.MaxOddDigit);
    }

    [Theory]
    [InlineData("-1350", 3, 5)]
    [InlineData("  2468 ", 0, null)]
    public void Task16_11_OddDigits_NegativeAndEvenOnly(string input, int expectedCount, int? expectedMax)
    {
        var result = StringDigitLogic.AnalyzeOddDigits(input);
        Assert.True(result.IsValid);
        Assert.Equal(expectedCount, result.OddCount);
        Assert.Equal(expectedMax, result.MaxOddDigit);
    }

    [Theory]
    [InlineData("")]
    [InlineData("-")]
    [InlineData("12a3")]
    public void Task16_11_OddDigits_InvalidInput_Rejected(string input)
    {
        var result = StringDigitLogic.AnalyzeOddDigits(input);
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Task16_11_MatchingEdgeWords_SampleCases()
    {
        var withTwo = StringDigitLogic.CountMatchingEdgeWords("дом пицца мама окно оно.");
        Assert.True(withTwo.IsValid);
        Assert.Equal(2, withTwo.MatchCount);
        Assert.Equal(new[] { "окно", "оно" }, withTwo.Words);

        // В слове «заказ» первая и последняя буквы тоже совпадают («з»), поэтому совпадений 3
        var reportText = StringDigitLogic.CountMatchingEdgeWords("заказ пицца мама окно оно.");
        Assert.True(reportText.IsValid);
        Assert.Equal(3, reportText.MatchCount);
        Assert.Equal(new[] { "заказ", "окно", "оно" }, reportText.Words);
    }

    [Theory]
    [InlineData("")]
    [InlineData("без точки")]
    [InlineData(".")]
    public void Task16_11_MatchingEdgeWords_InvalidInput_Rejected(string input)
    {
        var result = StringDigitLogic.CountMatchingEdgeWords(input);
        Assert.False(result.IsValid);
    }

    [Fact]
    public void Task17_11_Point2D_FindsFarthestFromOrigin()
    {
        var points = new[]
        {
            new Point2D(3, 4),
            new Point2D(-6, 8),
            new Point2D(1, -2),
            new Point2D(0, 5)
        };

        var farthest = Point2DAnalyzer.FindFarthestPoint(points);
        Assert.Equal(-6, farthest.X);
        Assert.Equal(8, farthest.Y);
        Assert.Equal(10.0, farthest.DistanceFromOrigin(), 6);
    }

    [Theory]
    [InlineData("3.5", true, 3.5)]
    [InlineData("-6,25", true, -6.25)]
    [InlineData("abc", false, 0)]
    [InlineData("", false, 0)]
    public void Task17_11_Point2D_CoordinateParsing(string raw, bool expectedOk, double expectedValue)
    {
        var ok = Point2DAnalyzer.TryParseCoordinate(raw, out var value);
        Assert.Equal(expectedOk, ok);
        if (expectedOk) Assert.Equal(expectedValue, value, 6);
    }

    [Fact]
    public void Task02_12_PizzaManager_All8ReportCases()
    {
        var logFile = Path.Combine(Path.GetTempPath(), $"crosta-mgr-{Guid.NewGuid():N}.log");
        try
        {
            var manager = new PizzaCatalogManager(logFile);
            using var output = new StringWriter();

            // 7. Empty list average -> prevents divide by zero
            Assert.Null(manager.CalculateAveragePrice(output));
            Assert.Contains("Нет пицц для вычисления средней цены.", output.ToString());

            // 2. Invalid price -> rejected safely
            Assert.False(manager.AddPizza("Тест", "abc", output));
            Assert.False(manager.AddPizza("Тест", "-5", output));

            // 1 & 6. Add 3 pizzas matching report average scenario
            Assert.True(manager.AddPizza("Маргарита DOC", "9,50", output));
            Assert.True(manager.AddPizza("Пепперони", "12.40", output));
            Assert.True(manager.AddPizza("Трюфельная", "13,20", output));

            // 3. Show list safely even with null entry injected
            var withNull = new PizzaCatalogManager(logFile, new List<PizzaItem?>
            {
                null,
                new PizzaItem("Маргарита DOC", 9.50m)
            });
            using var showOut = new StringWriter();
            Assert.Equal(1, withNull.ShowPizzas(showOut));
            Assert.Contains("Маргарита DOC", showOut.ToString());

            // 4. Case-insensitive search
            using var searchFound = new StringWriter();
            Assert.Equal(1, manager.SearchPizzas("МАРГ", searchFound));
            Assert.Contains("Маргарита DOC", searchFound.ToString());

            // 5. Missing pizza search
            using var searchMissing = new StringWriter();
            Assert.Equal(0, manager.SearchPizzas("Ананас", searchMissing));
            Assert.Contains("Подходящая пицца не найдена.", searchMissing.ToString());

            // 6. Average price: (9.50 + 12.40 + 13.20) / 3 = 11.70
            using var avgOut = new StringWriter();
            Assert.Equal(11.70m, manager.CalculateAveragePrice(avgOut));

            // 8. Log file written
            manager.Log("Штатный выход пользователя из программы.");
            Assert.True(File.Exists(logFile));
            Assert.Contains("Маргарита DOC", File.ReadAllText(logFile));
        }
        finally
        {
            if (File.Exists(logFile)) File.Delete(logFile);
        }
    }
}
