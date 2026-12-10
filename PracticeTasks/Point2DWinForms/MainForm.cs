using System.Drawing;
using System.Windows.Forms;

namespace Point2DWinForms;

public sealed class MainForm : Form
{
    private readonly List<Point2D> _points = new();
    private readonly TextBox _txtX;
    private readonly TextBox _txtY;
    private readonly ListBox _lstPoints;
    private readonly Label _lblResult;

    public MainForm()
    {
        Text = "Анализ точек плоскости (Структура Point2D)";
        ClientSize = new Size(760, 360);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);

        var lblX = new Label
        {
            Text = "Координата X:",
            Location = new Point(20, 22),
            Size = new Size(118, 28),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtX = new TextBox
        {
            Location = new Point(142, 20),
            Size = new Size(105, 29)
        };

        var lblY = new Label
        {
            Text = "Y:",
            Location = new Point(262, 22),
            Size = new Size(26, 28),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtY = new TextBox
        {
            Location = new Point(292, 20),
            Size = new Size(105, 29)
        };

        var btnAdd = new Button
        {
            Text = "Добавить точку",
            Location = new Point(20, 62),
            Size = new Size(168, 36)
        };
        btnAdd.Click += BtnAdd_Click;

        var btnFindMax = new Button
        {
            Text = "Найти макс. удалённую",
            Location = new Point(198, 62),
            Size = new Size(235, 36)
        };
        btnFindMax.Click += BtnFindMax_Click;

        _lstPoints = new ListBox
        {
            Location = new Point(20, 112),
            Size = new Size(720, 175),
            Font = new Font("Consolas", 10F, FontStyle.Regular, GraphicsUnit.Point)
        };

        _lblResult = new Label
        {
            Text = "Добавьте точки в память программы.",
            Location = new Point(20, 306),
            Size = new Size(495, 30),
            ForeColor = Color.DarkGreen,
            Font = new Font("Segoe UI", 10F, FontStyle.Bold, GraphicsUnit.Point),
            TextAlign = ContentAlignment.MiddleLeft
        };

        var btnClear = new Button
        {
            Text = "Очистить",
            Location = new Point(526, 302),
            Size = new Size(110, 36)
        };
        btnClear.Click += (_, _) => ClearAll();

        var btnExit = new Button
        {
            Text = "Выход",
            Location = new Point(646, 302),
            Size = new Size(94, 36)
        };
        btnExit.Click += BtnExit_Click;

        Controls.AddRange([lblX, _txtX, lblY, _txtY, btnAdd, btnFindMax, _lstPoints, _lblResult, btnClear, btnExit]);
    }

    private void BtnAdd_Click(object? sender, EventArgs e)
    {
        if (!Point2DAnalyzer.TryParseCoordinate(_txtX.Text, out var x))
        {
            ShowInputError("Введите корректное числовое значение координаты X.", _txtX);
            return;
        }

        if (!Point2DAnalyzer.TryParseCoordinate(_txtY.Text, out var y))
        {
            ShowInputError("Введите корректное числовое значение координаты Y.", _txtY);
            return;
        }

        var point = new Point2D(x, y);
        _points.Add(point);
        _lstPoints.Items.Add($"Точка {point} — расстояние {point.DistanceFromOrigin():F2}");
        _lblResult.Text = $"Добавлена точка {point}. Всего в памяти: {_points.Count}";

        _txtX.Clear();
        _txtY.Clear();
        _txtX.Focus();
    }

    private void BtnFindMax_Click(object? sender, EventArgs e)
    {
        if (_points.Count == 0)
        {
            ShowInputError("В памяти нет ни одной точки. Сначала добавьте хотя бы одну точку.", _txtX);
            return;
        }

        var pointsArray = _points.ToArray();
        var farthest = Point2DAnalyzer.FindFarthestPoint(pointsArray);
        var distance = farthest.DistanceFromOrigin();

        _lblResult.Text = $"Максимум: {farthest}, d = {distance:F2}";

        var choice = MessageBox.Show(
            this,
            $"Всего точек в памяти: {pointsArray.Length}\n" +
            $"Максимально удалённая от начала координат (0; 0):\n" +
            $"Точка {farthest}, расстояние = {distance:F2}\n\n" +
            $"Повторить работу программы и очистить список точек?",
            "Результат расчёта",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Information);

        if (choice == DialogResult.Yes)
            ClearAll();
        else
            Close();
    }

    private void ShowInputError(string message, TextBox targetControl)
    {
        MessageBox.Show(this, message, "Некорректный ввод данных", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        targetControl.Focus();
        targetControl.SelectAll();
    }

    private void ClearAll()
    {
        _points.Clear();
        _lstPoints.Items.Clear();
        _txtX.Clear();
        _txtY.Clear();
        _lblResult.Text = "Добавьте точки в память программы.";
        _txtX.Focus();
    }

    private void BtnExit_Click(object? sender, EventArgs e)
    {
        Close();
    }
}
