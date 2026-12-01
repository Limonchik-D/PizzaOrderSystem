using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;
using PizzaOrderSystem.Models;

namespace PizzaOrderSystem.Services;

public static class ReportWorkbook
{
    public static byte[] Create(AdminStatsDto stats)
    {
        using var bytes = new MemoryStream();
        using (var zip = new ZipArchive(bytes, ZipArchiveMode.Create, leaveOpen: true))
        {
            Write(zip, "[Content_Types].xml", """
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                </Types>
                """);
            Write(zip, "_rels/.rels", """
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);
            Write(zip, "xl/workbook.xml", """
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
                          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets><sheet name="Сводка CROSTA" sheetId="1" r:id="rId1"/></sheets>
                </workbook>
                """);
            Write(zip, "xl/_rels/workbook.xml.rels", """
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                </Relationships>
                """);
            using var sheet = zip.CreateEntry("xl/worksheets/sheet1.xml").Open();
            using var xml = XmlWriter.Create(sheet, new XmlWriterSettings { Encoding = new UTF8Encoding(false) });
            const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            xml.WriteStartElement("worksheet", ns);
            xml.WriteStartElement("cols", ns);
            xml.WriteStartElement("col", ns);
            xml.WriteAttributeString("min", "1"); xml.WriteAttributeString("max", "1");
            xml.WriteAttributeString("width", "42"); xml.WriteAttributeString("customWidth", "1");
            xml.WriteEndElement();
            xml.WriteEndElement();
            xml.WriteStartElement("sheetData", ns);
            var number = 0;
            foreach (var row in Rows(stats))
            {
                xml.WriteStartElement("row", ns);
                xml.WriteAttributeString("r", (++number).ToString(CultureInfo.InvariantCulture));
                foreach (var value in row)
                {
                    xml.WriteStartElement("c", ns);
                    if (value is string text)
                    {
                        xml.WriteAttributeString("t", "inlineStr");
                        xml.WriteStartElement("is", ns);
                        xml.WriteElementString("t", ns, text);
                        xml.WriteEndElement();
                    }
                    else xml.WriteElementString("v", ns, Convert.ToString(value, CultureInfo.InvariantCulture));
                    xml.WriteEndElement();
                }
                xml.WriteEndElement();
            }
            xml.WriteEndElement();
            xml.WriteEndElement();
        }
        return bytes.ToArray();
    }

    private static IEnumerable<object[]> Rows(AdminStatsDto stats)
    {
        yield return ["CROSTA · Сводка за всё время"];
        yield return ["Заказы", stats.TotalOrders];
        yield return ["Активные заказы", stats.ActiveOrders];
        yield return ["Выручка выполненных заказов, EUR", stats.GrossRevenueEur];
        yield return ["Средний чек, EUR", stats.AverageOrderValueEur];
        yield return ["Среднее время выполнения, мин", stats.AverageCompletionMinutes];
        yield return ["Статус", "Количество"];
        foreach (var status in stats.OrdersByStatus) yield return [OrderPricing.NextStatusLabel(status.Status), status.Count];
        yield return ["Пицца", "Продано", "Сумма позиций, EUR"];
        foreach (var pizza in stats.TopPizzas) yield return [pizza.PizzaName, pizza.UnitsSold, pizza.RevenueEur];
    }

    private static void Write(ZipArchive zip, string path, string value)
    {
        using var output = new StreamWriter(zip.CreateEntry(path).Open(), new UTF8Encoding(false));
        output.Write(value);
    }
}
