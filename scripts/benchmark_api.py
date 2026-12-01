"""End-to-end latency on a local demo instance. Creates and cancels synthetic orders."""
import argparse
import json
from statistics import median, quantiles
from time import perf_counter
from urllib.parse import quote
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--base", default="http://localhost:5180")
args = parser.parse_args()

def request(path, data=None):
    body = None if data is None else json.dumps(data).encode()
    with urlopen(Request(args.base + "/api/" + path, body, {"Content-Type": "application/json"}), timeout=15) as res:
        return json.load(res)

def measure(label, function, iterations):
    results = []
    function()
    for _ in range(iterations):
        started = perf_counter()
        function()
        results.append((perf_counter() - started) * 1000)
    print(f"{label}: n={iterations}, p50={median(results):.2f} ms, p95={quantiles(results, n=100, method='inclusive')[94]:.2f} ms")

measure("catalogue search", lambda: request("menu?search=" + quote("МаРгАрИтА")), 30)
measure("catalogue filter", lambda: request("menu?sizeId=1&category=" + quote("Классика")), 30)
orders = []

def checkout():
    orders.append(request("orders", {"customerName": "Замер CROSTA", "customerPhone": "37300009999",
        "customerEmail": "benchmark@example.test", "gdprConsentAccepted": True, "deliveryMethod": "Pickup",
        "paymentMethod": "CashOnDelivery", "items": [{"pizzaId": 1, "sizeId": size, "quantity": 2}
        for size in (1, 2, 3)]}))

try:
    measure("guest checkout", checkout, 20)
finally:
    for order in orders:
        request("orders/" + order["orderNumber"] + "/cancel", {"email": "benchmark@example.test"})
