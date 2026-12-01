namespace PizzaOrderSystem.Models;

public record IngredientDto(int Id, string Name, decimal PriceEur, bool IsExtra, bool IsActive);
public record IngredientRequest(string? Name, decimal PriceEur, bool IsExtra = true, bool IsActive = true);
public record PizzaDto(int Id, string Sku, string Name, string Description, string Ingredients, string Category,
    string DietaryTag, decimal BasePriceEur, int PrepMinutes, int CaloriesKcal, bool IsAvailable, string PhotoUrl,
    int[] IngredientIds, int[] SizeIds);
public record PizzaSizeDto(int Id, string Code, string Label, int DiameterCm, int WeightGrams, decimal PriceMultiplier);
public record CreatePizzaRequest(string? Name, string? Description, string? Ingredients, string? Category,
    string? DietaryTag, decimal BasePriceEur, int PrepMinutes, int CaloriesKcal, int[]? IngredientIds,
    string? PhotoUrl = null);
public record PromotionDto(int Id, string Badge, string Title, string Subtitle, string? PromoCode,
    string ValidUntil, string? TargetCategory, bool IsActive, decimal DiscountPercent);
public record PromotionRequest(string? Badge, string? Title, string? Subtitle, string? PromoCode,
    DateOnly ValidUntil, string? TargetCategory, bool IsActive, decimal DiscountPercent);
public record UserProfileDto(int Id, string Email, string FullName, string Phone, string DefaultAddress, string Role,
    decimal BonusBalance, string CreatedAtUtc);
public record RegisterRequest(string? Email, string? Password, string? FullName, string? Phone, string? DefaultAddress);
public record LoginRequest(string? Email, string? Password);
public record UpdateProfileRequest(string? FullName, string? Phone, string? DefaultAddress);
public record ResetRequest(string? Email);
public record ResetPasswordRequest(string? Token, string? Password);
public record StaffAccountDto(int Id, string FullName, string Email, string Role, bool IsActive);
public record StaffAccountRequest(string? FullName, string? Email, string? Password, bool IsActive = true);
public record BonusTransactionDto(int Id, int UserId, string? OrderNumber, string Type, decimal DeltaAmount,
    string Description, string CreatedAtUtc);
public record ProfileDetailsDto(UserProfileDto User, List<BonusTransactionDto> BonusHistory, List<OrderDetailDto> Orders);
public record OrderIngredientDto(int Id, string Name, bool IsRemoved, decimal PriceEur);
public record OrderItemDetailDto(int Id, int PizzaId, string PizzaName, string SizeCode, string SizeLabel, int Quantity,
    decimal UnitPriceEur, decimal LineTotalEur, List<OrderIngredientDto> Ingredients);
public record OrderStatusHistoryDto(int Id, string Status, string Note, string ChangedByRole, string ChangedAtUtc);
public record OrderDetailDto(int Id, string OrderNumber, int? UserId, string CustomerName, string CustomerPhone,
    string CustomerEmail, string DeliveryAddress, bool GdprConsentAccepted, bool MarketingOptIn, string Status,
    string PaymentMethod, decimal NetSubtotalEur, decimal VatAmountEur, decimal DeliveryFeeEur, decimal BonusSpentEur,
    decimal BonusEarnedEur, decimal TotalEur, string? CustomerComment, string CreatedAtUtc, string UpdatedAtUtc,
    List<OrderItemDetailDto> Items, List<OrderStatusHistoryDto> History, string DeliveryMethod,
    decimal DiscountAmount, string? PromoCode, int EtaMinutes);
public record CreateOrderItemRequest(int PizzaId, int SizeId, int Quantity, int[]? ExtraIngredientIds = null,
    int[]? RemovedIngredientIds = null);
public record CreateOrderRequest(string? CustomerName, string? CustomerPhone, string? CustomerEmail,
    string? DeliveryAddress, bool GdprConsentAccepted, bool MarketingOptIn, string? PaymentMethod,
    string? CustomerComment, List<CreateOrderItemRequest?>? Items, int? UserId = null, decimal BonusToSpend = 0,
    string? DeliveryMethod = "Delivery", string? PromoCode = null, Guid? CheckoutKey = null);
public record UpdateOrderStatusRequest(string? Status, string? ChangedByRole, string? Note);
public record OrderStatusCountDto(string Status, int Count);
public record TopPizzaDto(string PizzaName, int UnitsSold, decimal RevenueEur);
public record AdminStatsDto(int TotalOrders, int ActiveOrders, decimal GrossRevenueEur, decimal NetRevenueEur,
    decimal VatTotalEur, decimal AverageOrderValueEur, decimal TotalBonusIssued, decimal TotalBonusRedeemed,
    List<OrderStatusCountDto> OrdersByStatus, List<TopPizzaDto> TopPizzas, decimal AverageCompletionMinutes);
public sealed class BusinessException(string message) : Exception(message);
