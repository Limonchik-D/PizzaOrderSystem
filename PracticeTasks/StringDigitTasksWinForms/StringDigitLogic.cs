namespace StringDigitTasksWinForms;

public readonly record struct OddDigitsResult(bool IsValid, int OddCount, int? MaxOddDigit, string Message);

public readonly record struct MatchingWordsResult(bool IsValid, int MatchCount, IReadOnlyList<string> Words, string Message);

public static class StringDigitLogic
{
    private static readonly char[] WordSeparators =
    [
        ' ', '\t', '\r', '\n', ',', ';', ':', '!', '?', '—', '-', '(', ')', '"', '«', '»'
    ];

    /// <summary>
    /// Задание 1: Найти количество нечётных цифр и максимальную нечётную цифру числа X.
    /// </summary>
    public static OddDigitsResult AnalyzeOddDigits(string? input)
    {
        var trimmed = input?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed))
            return new OddDigitsResult(false, 0, null, "Введите целое число X.");

        var startIndex = trimmed[0] == '-' ? 1 : 0;
        if (startIndex >= trimmed.Length)
            return new OddDigitsResult(false, 0, null, "Введите корректное целое число X.");

        var oddCount = 0;
        int? maxOdd = null;

        for (var i = startIndex; i < trimmed.Length; i++)
        {
            var ch = trimmed[i];
            if (!char.IsAsciiDigit(ch))
                return new OddDigitsResult(false, 0, null, "Число X должно содержать только десятичные цифры (и необязательный знак «-» в начале).");

            var digit = ch - '0';
            if (digit % 2 != 0)
            {
                oddCount++;
                if (maxOdd is null || digit > maxOdd.Value)
                    maxOdd = digit;
            }
        }

        if (oddCount == 0)
            return new OddDigitsResult(true, 0, null, "Количество нечётных цифр: 0; нечётные цифры отсутствуют.");

        return new OddDigitsResult(true, oddCount, maxOdd, $"Количество нечётных цифр: {oddCount}; максимальная: {maxOdd}");
    }

    /// <summary>
    /// Задание 29: Дан текст, оканчивающийся точкой. Найти количество слов с совпадающими первым и последним символами.
    /// </summary>
    public static MatchingWordsResult CountMatchingEdgeWords(string? input)
    {
        var trimmed = input?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed))
            return new MatchingWordsResult(false, 0, [], "Введите текст, оканчивающийся точкой.");

        if (!trimmed.EndsWith('.'))
            return new MatchingWordsResult(false, 0, [], "Текст обязательно должен заканчиваться точкой «.»");

        var body = trimmed.TrimEnd('.');
        var words = body.Split(WordSeparators, StringSplitOptions.RemoveEmptyEntries);
        if (words.Length == 0)
            return new MatchingWordsResult(false, 0, [], "Текст должен содержать хотя бы одно слово перед точкой.");

        var matched = new List<string>();
        foreach (var rawWord in words)
        {
            var normalized = rawWord.ToLowerInvariant();
            if (normalized.Length > 0 && normalized[0] == normalized[^1])
                matched.Add(rawWord);
        }

        var message = matched.Count > 0
            ? $"Найдено слов: {matched.Count} ({string.Join(", ", matched)})"
            : "Найдено слов: 0";

        return new MatchingWordsResult(true, matched.Count, matched, message);
    }
}
