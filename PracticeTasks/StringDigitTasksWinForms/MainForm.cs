using System.Drawing;
using System.Windows.Forms;

namespace StringDigitTasksWinForms;

public sealed class MainForm : Form
{
    private readonly TextBox _txtNumberX;
    private readonly TextBox _txtNumberResult;
    private readonly TextBox _txtSentence;
    private readonly TextBox _txtSentenceResult;

    public MainForm()
    {
        Text = "Обработка числа и текста (Вариант Махвиладзе Д.В.)";
        ClientSize = new Size(760, 420);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);

        var grpTask1 = new GroupBox
        {
            Text = "Задание 1: Нечётные цифры числа X",
            Location = new Point(20, 16),
            Size = new Size(720, 155)
        };

        var lblNumberX = new Label
        {
            Text = "Введите число X:",
            Location = new Point(16, 40),
            Size = new Size(165, 26),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtNumberX = new TextBox
        {
            Location = new Point(188, 38),
            Size = new Size(375, 29),
            PlaceholderText = "Например: 749138"
        };

        var btnCalcDigits = new Button
        {
            Text = "Вычислить",
            Location = new Point(575, 36),
            Size = new Size(125, 34)
        };
        btnCalcDigits.Click += BtnCalcDigits_Click;

        var lblNumberResult = new Label
        {
            Text = "Результат:",
            Location = new Point(16, 94),
            Size = new Size(165, 26),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtNumberResult = new TextBox
        {
            Location = new Point(188, 92),
            Size = new Size(512, 29),
            ReadOnly = true,
            BackColor = SystemColors.Window
        };

        grpTask1.Controls.AddRange([lblNumberX, _txtNumberX, btnCalcDigits, lblNumberResult, _txtNumberResult]);

        var grpTask29 = new GroupBox
        {
            Text = "Задание 29: Слова с совпадением 1-го и последнего символов",
            Location = new Point(20, 186),
            Size = new Size(720, 155)
        };

        var lblSentence = new Label
        {
            Text = "Текст (с точкой):",
            Location = new Point(16, 40),
            Size = new Size(165, 26),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtSentence = new TextBox
        {
            Location = new Point(188, 38),
            Size = new Size(375, 29),
            PlaceholderText = "Например: заказ пицца мама окно оно."
        };

        var btnCalcWords = new Button
        {
            Text = "Подсчитать",
            Location = new Point(575, 36),
            Size = new Size(125, 34)
        };
        btnCalcWords.Click += BtnCalcWords_Click;

        var lblSentenceResult = new Label
        {
            Text = "Результат:",
            Location = new Point(16, 94),
            Size = new Size(165, 26),
            TextAlign = ContentAlignment.MiddleLeft
        };

        _txtSentenceResult = new TextBox
        {
            Location = new Point(188, 92),
            Size = new Size(512, 29),
            ReadOnly = true,
            BackColor = SystemColors.Window
        };

        grpTask29.Controls.AddRange([lblSentence, _txtSentence, btnCalcWords, lblSentenceResult, _txtSentenceResult]);

        var btnClearAll = new Button
        {
            Text = "Очистить все поля",
            Location = new Point(418, 360),
            Size = new Size(195, 38)
        };
        btnClearAll.Click += (_, _) => ClearAllFields();

        var btnExit = new Button
        {
            Text = "Выход",
            Location = new Point(625, 360),
            Size = new Size(115, 38)
        };
        btnExit.Click += BtnExit_Click;

        Controls.AddRange([grpTask1, grpTask29, btnClearAll, btnExit]);
    }

    private void BtnCalcDigits_Click(object? sender, EventArgs e)
    {
        var result = StringDigitLogic.AnalyzeOddDigits(_txtNumberX.Text);
        if (!result.IsValid)
        {
            ShowInputError(result.Message, _txtNumberX);
            return;
        }

        _txtNumberResult.Text = result.Message;
        AskToRepeat();
    }

    private void BtnCalcWords_Click(object? sender, EventArgs e)
    {
        var result = StringDigitLogic.CountMatchingEdgeWords(_txtSentence.Text);
        if (!result.IsValid)
        {
            ShowInputError(result.Message, _txtSentence);
            return;
        }

        _txtSentenceResult.Text = result.Message;
        AskToRepeat();
    }

    private void ShowInputError(string message, TextBox targetControl)
    {
        MessageBox.Show(this, message, "Некорректный ввод данных", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        targetControl.Focus();
        targetControl.SelectAll();
    }

    private void ClearAllFields()
    {
        _txtNumberX.Clear();
        _txtNumberResult.Clear();
        _txtSentence.Clear();
        _txtSentenceResult.Clear();
        _txtNumberX.Focus();
    }

    private void BtnExit_Click(object? sender, EventArgs e)
    {
        Close();
    }

    private void AskToRepeat()
    {
        var choice = MessageBox.Show(
            this,
            "Вычисления выполнены успешно.\nПовторить работу программы и очистить все поля?",
            "Повтор работы",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Question);

        if (choice == DialogResult.Yes)
            ClearAllFields();
        else
            Close();
    }
}
