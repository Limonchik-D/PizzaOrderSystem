using System.Globalization;

namespace Point2DWinForms;

public readonly struct Point2D
{
    public double X { get; }
    public double Y { get; }

    public Point2D(double x, double y)
    {
        X = x;
        Y = y;
    }

    public double DistanceFromOrigin() => Math.Sqrt(X * X + Y * Y);

    public override string ToString() => $"({X:G}; {Y:G})";
}

public static class Point2DAnalyzer
{
    public static bool TryParseCoordinate(string? raw, out double value)
    {
        value = 0;
        var trimmed = raw?.Trim();
        if (string.IsNullOrEmpty(trimmed))
            return false;

        var normalized = trimmed.Replace(',', '.');
        return double.TryParse(normalized, NumberStyles.Float, CultureInfo.InvariantCulture, out value)
            && double.IsFinite(value);
    }

    public static Point2D FindFarthestPoint(Point2D[] points)
    {
        if (points is null || points.Length == 0)
            throw new ArgumentException("Список точек не может быть пустым.", nameof(points));

        var farthest = points[0];
        var maxDistance = farthest.DistanceFromOrigin();

        for (var i = 1; i < points.Length; i++)
        {
            var distance = points[i].DistanceFromOrigin();
            if (distance > maxDistance)
            {
                maxDistance = distance;
                farthest = points[i];
            }
        }

        return farthest;
    }
}
