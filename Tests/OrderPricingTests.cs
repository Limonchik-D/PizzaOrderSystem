using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;
using Xunit;

namespace PizzaOrderSystem.Tests;

public sealed class OrderPricingTests
{
    [Theory]
    [InlineData(24.99, false, 2.50)]
    [InlineData(25, false, 0)]
    [InlineData(32, false, 0)]
    [InlineData(10, true, 0)]
    public void FulfillmentUsesGrossBeforeDiscount(double subtotal, bool pickup, double expected)
    {
        var items = (decimal)subtotal;
        var result = OrderPricing.Calculate(items, items, 10, pickup, false, 0, 0);
        Assert.Equal((decimal)expected, result.Delivery);
        Assert.Equal(items - result.Discount, result.Net + result.Vat);
        Assert.Equal(items - result.Discount + result.Delivery, result.Total);
    }

    [Fact]
    public void CalculatesPromotionAdditionAndBonusesWithCentRounding()
    {
        var pizza = OrderPricing.Unit(9.50m, 1.28m, 1.50m);
        Assert.Equal(13.66m, pizza);
        var result = OrderPricing.Calculate(pizza * 2 + 9.50m, pizza * 2, 10m, false, true, 5m, 4.25m);
        Assert.Equal(2.73m, result.Discount);
        Assert.Equal(29.84m, result.Total);
        Assert.Equal(1.49m, result.BonusEarned);
    }

    [Theory]
    [InlineData(false, 9, 1)]
    [InlineData(true, 2, 2.01)]
    [InlineData(true, 100, 2.71)]
    [InlineData(true, 100, -1)]
    [InlineData(true, 100, 0.001)]
    public void InvalidBonusFails(bool member, double balance, double requested)
        => Assert.Throws<BusinessException>(() => OrderPricing.Calculate(10m, 10m, 10m, true, member, (decimal)balance, (decimal)requested));

    [Fact]
    public void FullDiscountDoesNotProduceNegativeValues()
        => Assert.Equal(new OrderAmounts(0, 0, 0, 10, 0, 0, 0), OrderPricing.Calculate(10m, 10m, 100, true, true, 5, 0));

    [Theory]
    [InlineData("New", "Preparing", false, true)]
    [InlineData("Preparing", "Cancelled", false, true)]
    [InlineData("Baking", "Cancelled", false, false)]
    [InlineData("Baking", "ReadyForPickup", true, true)]
    [InlineData("Baking", "ReadyForPickup", false, false)]
    [InlineData("Baking", "OutForDelivery", true, false)]
    [InlineData("Baking", "OutForDelivery", false, true)]
    [InlineData("ReadyForPickup", "Delivered", true, true)]
    [InlineData("OutForDelivery", "Delivered", false, true)]
    [InlineData("Delivered", "Cancelled", false, false)]
    [InlineData("Cancelled", "New", false, false)]
    public void StatusMachineChecksTransitions(string initial, string next, bool pickup, bool allowed)
        => Assert.Equal(allowed, OrderPricing.CanTransition(initial, next, pickup));
}

public sealed class InputTests
{
    [Theory]
    [InlineData(1)]
    [InlineData(4)]
    [InlineData(30)]
    public void ValidatesOneTypicalAndMaximumLineCounts(int count)
    {
        var lines = Enumerable.Repeat<CreateOrderItemRequest?>(new(1, 2, 20), count).ToList();
        Assert.Equal(count, Input.OrderLines(lines).Length);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(31)]
    public void RejectsZeroAndMoreThanMaximumLines(int count)
        => Assert.Throws<BusinessException>(() => Input.OrderLines(Enumerable.Repeat<CreateOrderItemRequest?>(new(1, 2, 1), count).ToList()));

    [Theory]
    [InlineData(0, 2, 1)]
    [InlineData(1, 0, 1)]
    [InlineData(1, 1, 0)]
    [InlineData(1, 1, 21)]
    public void RejectsInvalidFields(int pizza, int size, int qty)
        => Assert.Throws<BusinessException>(() => Input.OrderLines([new(pizza, size, qty)]));

    [Fact]
    public void RejectsNullAndRepeatedOrContradictoryIngredients()
    {
        Assert.Throws<BusinessException>(() => Input.OrderLines(null));
        Assert.Throws<BusinessException>(() => Input.OrderLines([null]));
        Assert.Throws<BusinessException>(() => Input.OrderLines([new(1, 2, 1, [1, 1])]));
        Assert.Throws<BusinessException>(() => Input.OrderLines([new(1, 2, 1, [1], [1])]));
    }

    [Fact]
    public void NormalizesEmailAndPhone()
    {
        Assert.Equal("student@example.test", Input.Email(" STUDENT@example.test "));
        Assert.Equal("+37377700000", Input.Phone("+373 (777) 00-000"));
        Assert.Throws<BusinessException>(() => Input.Phone("123x"));
        Assert.Throws<BusinessException>(() => Input.Email("student"));
        Assert.Throws<BusinessException>(() => Input.Password("short"));
    }
}
