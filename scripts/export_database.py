"""Write a shareable PostgreSQL snapshot (schema, catalog, anonymized order rows)."""
import argparse
import csv
import html
import io
import subprocess
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=root / "Database" / "demo.html")
parser.add_argument("--database", default="crosta")
args = parser.parse_args()

sample_orders = "SELECT id FROM orders ORDER BY (status='Cancelled'),id DESC LIMIT 12"
sections = [
    ("Каталог", "SELECT id,sku,name,category,basepriceeur,isavailable FROM pizzas ORDER BY id LIMIT 24"),
    ("Размеры", "SELECT code,diametercm,weightgrams,pricemultiplier FROM pizzasizes ORDER BY id"),
    ("Заказы без контактных данных", f"""
        SELECT id,status,deliverymethod,paymentmethod,discountamount,totaleur,etaminutes,createdatutc
        FROM orders WHERE id IN ({sample_orders}) ORDER BY id DESC
    """),
    ("Позиции заказов", f"""
        SELECT orderid,pizzaname,quantity,unitpriceeur,linetotaleur FROM orderitems
        WHERE orderid IN ({sample_orders}) ORDER BY orderid DESC,id LIMIT 36
    """),
    ("Физическая схема", """
        SELECT c.table_name AS "таблица",c.column_name AS "поле",
          CASE WHEN c.data_type='numeric' THEN 'numeric('||c.numeric_precision||','||c.numeric_scale||')'
               WHEN c.character_maximum_length IS NOT NULL THEN c.data_type||'('||c.character_maximum_length||')'
               ELSE c.data_type END AS "тип",
          c.is_nullable AS "null",
          coalesce((SELECT string_agg(DISTINCT t.constraint_type, ', ' ORDER BY t.constraint_type)
            FROM information_schema.table_constraints t
            JOIN information_schema.key_column_usage k USING(constraint_catalog,constraint_schema,constraint_name)
            WHERE t.table_schema='public' AND t.table_name=c.table_name AND k.column_name=c.column_name), '') AS "ключ"
        FROM information_schema.columns c WHERE c.table_schema='public'
        ORDER BY c.table_name,c.ordinal_position
    """)
]

def psql(query):
    result = subprocess.run(["docker", "compose", "exec", "-T", "db", "psql", "-X", "-q", "-v",
                             "ON_ERROR_STOP=1", "-U", "crosta", "-d", args.database, "-c",
                             "COPY (" + query + ") TO STDOUT WITH CSV HEADER"], cwd=root,
                            check=True, stdout=subprocess.PIPE, text=True, encoding="utf-8")
    return list(csv.reader(io.StringIO(result.stdout)))

def row(columns, tag):
    return "<tr>" + "".join(f"<{tag}>{html.escape(value)}</{tag}>" for value in columns) + "</tr>"

page = ["""<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CROSTA · Снимок PostgreSQL</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f4ee;color:#20241e;font:16px/1.55 system-ui,sans-serif}
main{max-width:1100px;margin:auto;padding:3rem clamp(1rem,5vw,3.5rem)}
h1{font:700 clamp(2rem,6vw,3.8rem)/1.1 Georgia,serif;margin:0 0 1rem}h2{font:700 1.45rem Georgia,serif;margin:2rem 0 .7rem}
p{max-width:61ch}a{color:#a62120}nav{display:flex;flex-wrap:wrap;gap:.6rem 1.1rem}
.table-wrap{max-height:30rem;overflow:auto;background:#fffdf8;border:1px solid #d8dacc;border-radius:.65rem}
table{width:100%;border-collapse:collapse;font-size:.88rem}td,th{text-align:left;padding:.55rem .75rem;border-bottom:1px solid #d8dacc}
th{position:sticky;top:0;background:#ebece2;white-space:nowrap}tbody tr:nth-child(even){background:#fafaf3}
</style></head><body><main>
<h1>CROSTA · PostgreSQL</h1><p>Махвиладзе Давид Васильевич, группа 415. Статический снимок для защиты проекта.
Схема получена из PostgreSQL. В строках заказов скрыты контактные данные и номера отслеживания.</p>"""]
page.append("<p>Дата экспорта: " + datetime.now(timezone.utc).strftime("%d.%m.%Y %H:%M UTC") + ".</p>")
page.append("<nav aria-label='Разделы базы'>" + "".join(f"<a href='#table-{i}'>{title}</a>" for i, (title, _) in enumerate(sections)) + "</nav>")
for index, (title, query) in enumerate(sections):
    header, *rows = psql(query)
    body = "".join(row(values, "td") for values in rows)
    if not rows:
        body = f"<tr><td colspan='{len(header)}'>На дату экспорта записей нет.</td></tr>"
    page.append(f"<section id='table-{index}'><h2>{html.escape(title)}</h2><div class='table-wrap'><table><thead>"
                + row(header, "th") + "</thead><tbody>" + body + "</tbody></table></div></section>")
page.append("</main></body></html>")
args.output.write_text("\n".join(page) + "\n", encoding="utf-8")
print(args.output.resolve())
