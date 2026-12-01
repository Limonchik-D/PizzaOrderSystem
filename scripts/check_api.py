"""CROSTA API acceptance checks. Writes synthetic records to the selected demo DB."""
import argparse
import concurrent.futures
import io
import json
import time
import uuid
import zipfile
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import HTTPCookieProcessor, Request, build_opener, urlopen
from xml.etree import ElementTree

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--base", default="http://localhost:5180")
parser.add_argument("--mailpit", default="http://localhost:58025")
parser.add_argument("--skip-mail", action="store_true")
args = parser.parse_args()


def ask(client, path, status=200, body=None, method="GET"):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = Request(args.base + "/api" + path, data, {"Content-Type": "application/json"} if data else {}, method=method)
    try:
        res = client.open(req, timeout=15)
    except HTTPError as exc:
        res = exc
    with res:
        blob = res.read()
        assert res.code == status, (path, res.code, blob.decode(errors="replace"))
        return json.loads(blob) if blob and "json" in res.headers.get("Content-Type", "") else blob


def session():
    return build_opener(HTTPCookieProcessor(CookieJar()))


def login(client, identity, password):
    return ask(client, "/auth/login", body={"email": identity, "password": password}, method="POST")


def transition(client, order, status):
    return ask(client, f"/orders/{order['id']}/status", body={"status": status}, method="PATCH")


admin, kitchen, guest, member, another = (session() for _ in range(5))
assert login(admin, "admin@crosta.eu", "Admin123!")["role"] == "Admin"
assert login(kitchen, "kitchen@crosta.eu", "Kitchen123!")["role"] == "Kitchen"
ask(guest, "/orders", 401)
ask(kitchen, "/admin/stats", 403)
ask(kitchen, "/menu", 403, {"name": "not saved"}, "POST")

menu = ask(guest, "/menu")
assert len(menu) >= 9
pizza = ask(guest, "/menu?search=" + quote("МаРгАрИтА"))[0]
size = ask(guest, "/sizes")[0]
ingredients = ask(guest, "/ingredients")
extra = next(i for i in ingredients if i["isExtra"] and i["id"] not in pizza["ingredientIds"])
assert not any(p["sku"] == "PZ-005" for p in ask(guest, "/menu?sizeId=" + str(size["id"])))
assert pizza["id"] in [p["id"] for p in ask(guest, "/menu?ingredientId=" + str(pizza["ingredientIds"][0]))]
assert ask(guest, "/menu?sizeId=invalid", 400) in (b"", {"error": "Проверьте поля запроса."})
assert ask(guest, "/menu?search=%25") == []

suffix = uuid.uuid4().hex[:10]
phone = "373" + str(int(suffix[:8], 16)).zfill(10)
email = f"crosta-test-{suffix}@example.test"
registration = {"email": email, "phone": phone, "fullName": "Учебный клиент", "password": "Sample123!"}
account = ask(member, "/auth/register", 201, registration, "POST")
assert account["bonusBalance"] == 5
ask(another, "/auth/register", 409, registration, "POST")
assert login(another, phone, registration["password"])["id"] == account["id"]
ask(member, "/profile/1", 403)

line = {"pizzaId": pizza["id"], "sizeId": size["id"], "quantity": 2,
        "extraIngredientIds": [extra["id"]], "removedIngredientIds": [pizza["ingredientIds"][0]]}
body = {"customerName": "Учебный заказ", "customerPhone": phone, "customerEmail": email, "gdprConsentAccepted": True,
        "paymentMethod": "WalletOnline", "deliveryMethod": "Pickup", "items": [line], "promoCode": "crosta10", "bonusToSpend": 2}
ask(guest, "/orders", 403, dict(body, userId=account["id"]), "POST")
ask(member, "/orders", 400, dict(body, items=[]), "POST")
ask(member, "/orders", 400, dict(body, items=[dict(line, quantity=0)]), "POST")
ask(member, "/orders", 400, dict(body, promoCode="EXPIRED"), "POST")
ask(member, "/orders", 400, dict(body, deliveryMethod="Delivery"), "POST")
order = ask(member, "/orders", 201, body, "POST")
assert order["discountAmount"] > 0 and order["deliveryFeeEur"] == 0 and order["etaMinutes"] > 0
assert len(order["items"][0]["ingredients"]) == 2
assert round(order["items"][0]["lineTotalEur"] - order["discountAmount"] - 2, 2) == order["totalEur"]
assert ask(member, "/auth/me")["bonusBalance"] == 3
retry_body = dict(body, bonusToSpend=0, checkoutKey=str(uuid.uuid4()))
original = ask(member, "/orders", 201, retry_body, "POST")
replayed = ask(member, "/orders", 200, retry_body, "POST")
assert original["orderNumber"] == replayed["orderNumber"]
ask(member, "/orders", 400, dict(retry_body, promoCode=None), "POST")
ask(member, "/orders/" + original["orderNumber"] + "/cancel", 200, {}, "POST")

public = ask(guest, "/orders/" + order["orderNumber"])
assert public["customerEmail"] == public["customerName"] == public["deliveryAddress"] == "" and public["userId"] is None
ask(guest, "/orders/" + order["orderNumber"] + "/cancel", 404, {"email": email}, "POST")
assert transition(kitchen, order, "Preparing")["status"] == "Preparing"
assert transition(kitchen, order, "Baking")["status"] == "Baking"
ask(kitchen, f"/orders/{order['id']}/status", 400, {"status": "OutForDelivery"}, "PATCH")
assert transition(kitchen, order, "ReadyForPickup")["status"] == "ReadyForPickup"
assert transition(kitchen, order, "Delivered")["status"] == "Delivered"
assert ask(member, "/auth/me")["bonusBalance"] == round(3 + order["bonusEarnedEur"], 2)

cancel = ask(member, "/orders", 201, dict(body, bonusToSpend=1), "POST")
assert ask(member, "/orders/" + cancel["orderNumber"] + "/cancel", 200, {}, "POST")["status"] == "Cancelled"
assert ask(member, "/auth/me")["bonusBalance"] == round(3 + order["bonusEarnedEur"], 2)
guest_body = dict(body, bonusToSpend=0, paymentMethod="CashOnDelivery", customerEmail=f"guest-{suffix}@example.test")
guest_order = ask(guest, "/orders", 201, guest_body, "POST")
ask(guest, "/orders/" + guest_order["orderNumber"] + "/cancel", 404, {"email": email}, "POST")
assert ask(guest, "/orders/" + guest_order["orderNumber"] + "/cancel", 200,
           {"email": guest_body["customerEmail"]}, "POST")["status"] == "Cancelled"

with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    jobs = [pool.submit(ask, session(), "/orders", 201, guest_body, "POST") for _ in range(2)]
    simultaneous = [job.result() for job in jobs]
assert len({o["orderNumber"] for o in simultaneous}) == 2
for submitted in simultaneous:
    ask(guest, "/orders/" + submitted["orderNumber"] + "/cancel", 200, {"email": guest_body["customerEmail"]}, "POST")

registry = ask(admin, "/admin/ingredients")
assert len(registry) >= 6
test_ingredient = ask(admin, "/admin/ingredients", body={"name": "Тест " + suffix, "priceEur": 1.23}, method="POST")
ask(admin, f"/admin/ingredients/{test_ingredient['id']}", body=dict(test_ingredient, isActive=False), method="PUT")
test_pizza = ask(admin, "/menu", 201, {"name": "Учебная пицца " + suffix, "description": "Демонстрационная позиция",
    "ingredientIds": [test_ingredient["id"]], "category": "Классика", "dietaryTag": "Демо", "basePriceEur": 19.95,
    "prepMinutes": 15, "caloriesKcal": 800}, "POST")
assert test_pizza["basePriceEur"] == 19.95
renamed = dict(test_ingredient, name="Переименованный " + suffix, isActive=False)
ask(admin, f"/admin/ingredients/{test_ingredient['id']}", body=renamed, method="PUT")
assert any(p["id"] == test_pizza["id"] for p in ask(guest, "/menu?search=" + quote(renamed["name"])))
assert not any(i["id"] == test_ingredient["id"] for i in ask(guest, "/ingredients"))
ask(admin, f"/menu/{test_pizza['id']}/availability?isAvailable=false", method="PATCH")

stats = ask(admin, "/admin/stats")
assert stats["totalOrders"] >= 3 and stats["topPizzas"]
workbook = ask(admin, "/admin/report.xlsx")
with zipfile.ZipFile(io.BytesIO(workbook)) as report:
    assert report.testzip() is None
    sheet = ElementTree.fromstring(report.read("xl/worksheets/sheet1.xml"))
    assert "Среднее время выполнения" in "".join(sheet.itertext())

if not args.skip_mail:
    subscribed = ask(another, "/orders", 201, dict(body, marketingOptIn=True, bonusToSpend=0), "POST")
    ask(another, "/orders/" + subscribed["orderNumber"] + "/cancel", 200, {}, "POST")
    fresh_offer = ask(admin, "/admin/promotions", body={"title": "Учебная акция " + suffix, "badge": "ДЕМО",
        "subtitle": "Письмо для подписчиков", "validUntil": "2090-12-31", "isActive": True, "discountPercent": 0}, method="POST")
    assert ask(admin, f"/admin/promotions/{fresh_offer['id']}/notify", body={}, method="POST")["queued"] >= 1
    assert ask(admin, f"/admin/promotions/{fresh_offer['id']}/notify", body={}, method="POST")["queued"] == 0
    ask(guest, "/auth/forgot", 202, {"email": email}, "POST")
    deadline = time.monotonic() + 30
    seen = {}
    while time.monotonic() < deadline:
        query = "/api/v1/search?query=" + quote("to:" + email)
        with urlopen(args.mailpit + query, timeout=5) as response:
            seen = {message["Subject"]: message["ID"] for message in json.load(response)["messages"]}
        if all(any(text in subject for subject in seen) for text in ("Сброс пароля", "Готов к выдаче", "Учебная акция " + suffix)):
            break
        time.sleep(1)
    assert any("Заказ принят" in subject for subject in seen), seen
    assert any("Готов к выдаче" in subject for subject in seen), seen
    assert any("Учебная акция " + suffix in subject for subject in seen), seen
    ask(admin, f"/admin/promotions/{fresh_offer['id']}", body=dict(fresh_offer, isActive=False), method="PUT")
    reset_id = next(message_id for subject, message_id in seen.items() if "Сброс пароля" in subject)
    with urlopen(args.mailpit + "/api/v1/message/" + reset_id, timeout=5) as response:
        text = json.load(response)["Text"]
    token = text.split("#reset=")[1].split()[0]
    ask(guest, "/auth/reset", 204, {"token": token, "password": "Different123!"}, "POST")
    ask(guest, "/auth/reset", 400, {"token": token, "password": "Another123!"}, "POST")
    ask(member, "/auth/me", 401)
    assert login(member, email, "Different123!")["id"] == account["id"]

staff_account = ask(admin, "/admin/staff", body={"fullName": "Учебная кухня", "email": f"staff-{suffix}@example.test",
    "password": "Sample123!"}, method="POST")
temporary_staff = session()
assert login(temporary_staff, staff_account["email"], "Sample123!")["role"] == "Kitchen"
ask(temporary_staff, "/orders")
ask(admin, f"/admin/staff/{staff_account['id']}", body=dict(staff_account, isActive=False), method="PUT")
ask(temporary_staff, "/orders", 401)

print("PASS: catalogue, roles, signup, checkout, totals, concurrency, statuses, cancellation, XLSX and "
      + ("mail/reset" if not args.skip_mail else "mail skipped"))
