using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using PizzaOrderSystem.Data;
using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;

namespace PizzaOrderSystem.Controllers;

public static class CrostaApi
{
    public static void MapCrostaApi(this WebApplication app)
    {
        var api = app.MapGroup("/api");
        MapAccounts(api);
        MapCatalog(api);
        MapOrders(api);
        MapAdmin(api);
    }

    private static void MapAccounts(RouteGroupBuilder api)
    {
        var auth = api.MapGroup("/auth").RequireRateLimiting("Account");
        auth.MapPost("/register", async (RegisterRequest body, PizzaRepository repo, HttpContext http, CancellationToken ct) =>
        {
            var (user, stamp) = await repo.RegisterAsync(body, ct);
            await SignInAsync(http, user, stamp);
            return Results.Created($"/api/profile/{user.Id}", user);
        });
        auth.MapPost("/login", async (LoginRequest body, PizzaRepository repo, HttpContext http, CancellationToken ct) =>
        {
            var result = await repo.LoginAsync(body, ct);
            if (result is null) return Results.Json(new { error = "Проверьте логин и пароль." }, statusCode: 401);
            var (user, stamp) = result.Value;
            await SignInAsync(http, user, stamp);
            return Results.Ok(user);
        });
        auth.MapGet("/me", async (PizzaRepository repo, ClaimsPrincipal user, CancellationToken ct) =>
            Found(await repo.GetUserAsync(UserId(user)!.Value, ct))).RequireAuthorization();
        auth.MapPost("/logout", async (HttpContext http) =>
        {
            await http.SignOutAsync();
            return Results.NoContent();
        }).RequireAuthorization();
        auth.MapPost("/forgot", async (ResetRequest body, PizzaRepository repo, IConfiguration config, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(config["Crosta:SmtpHost"]))
                return Results.Json(new { error = "Почтовый сервис пока недоступен." }, statusCode: 503);
            await repo.RequestResetAsync(body, ct);
            return Results.Accepted();
        });
        auth.MapPost("/reset", async (ResetPasswordRequest body, PizzaRepository repo, CancellationToken ct) =>
        {
            await repo.ResetPasswordAsync(body, ct);
            return Results.NoContent();
        });
        api.MapGet("/profile/{id:int}", async (int id, PizzaRepository repo, ClaimsPrincipal user, CancellationToken ct) =>
            UserId(user) == id ? Found(await repo.GetProfileAsync(id, ct)) : Results.Forbid()).RequireAuthorization();
        api.MapPut("/profile/{id:int}", async (int id, UpdateProfileRequest body, PizzaRepository repo, ClaimsPrincipal user,
            CancellationToken ct) =>
            UserId(user) == id ? Found(await repo.UpdateProfileAsync(id, body, ct)) : Results.Forbid()).RequireAuthorization();
    }

    private static void MapCatalog(RouteGroupBuilder api)
    {
        api.MapGet("/menu", (string? category, string? search, int? sizeId, int? ingredientId, PizzaRepository repo, CancellationToken ct) =>
            repo.GetMenuAsync(false, category, search, sizeId, ingredientId, ct));
        api.MapGet("/sizes", (PizzaRepository repo, CancellationToken ct) => repo.GetSizesAsync(ct));
        api.MapGet("/ingredients", (PizzaRepository repo, CancellationToken ct) => repo.GetIngredientsAsync(false, ct));
        api.MapGet("/promotions", (PizzaRepository repo, CancellationToken ct) => repo.GetPromotionsAsync(false, ct));
        api.MapGet("/menu/all", (PizzaRepository repo, CancellationToken ct) => repo.GetMenuAsync(true, null, null, null, null, ct))
            .RequireAuthorization("Admin");
        api.MapPost("/menu", async (CreatePizzaRequest body, PizzaRepository repo, ILogger<PizzaRepository> log, CancellationToken ct) =>
        {
            var pizza = (await repo.SavePizzaAsync(null, body, ct))!;
            log.LogInformation("PizzaCreated {PizzaId}", pizza.Id);
            return Results.Created($"/api/menu/{pizza.Id}", pizza);
        }).RequireAuthorization("Admin");
        api.MapPut("/menu/{id:int}", async (int id, CreatePizzaRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SavePizzaAsync(id, body, ct))).RequireAuthorization("Admin");
        api.MapPatch("/menu/{id:int}/availability", async (int id, bool? isAvailable, PizzaRepository repo, CancellationToken ct) =>
            await repo.SetPizzaAvailabilityAsync(id, isAvailable, ct) ? Results.Ok(new { id }) : Results.NotFound())
            .RequireAuthorization("Admin");
    }

    private static void MapOrders(RouteGroupBuilder api)
    {
        api.MapGet("/orders", (string? status, PizzaRepository repo, CancellationToken ct) => repo.GetOrdersAsync(status, null, ct))
            .RequireAuthorization("Staff");
        api.MapGet("/orders/{orderNumber}", async (string orderNumber, PizzaRepository repo, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var order = await repo.GetOrderAsync(orderNumber, ct);
            if (order is null) return Results.NotFound(new { error = "Заказ не найден. Проверьте его номер." });
            var staffOrOwner = user.IsInRole("Admin") || user.IsInRole("Kitchen") || order.UserId is int id && UserId(user) == id;
            return Results.Ok(staffOrOwner ? order : PublicOrder(order));
        }).RequireRateLimiting("Order");
        api.MapPost("/orders", async (CreateOrderRequest body, PizzaRepository repo, ClaimsPrincipal user,
            ILogger<PizzaRepository> log, CancellationToken ct) =>
        {
            var authenticatedId = user.IsInRole("Customer") ? UserId(user) : null;
            if (body.UserId is int supplied && supplied != authenticatedId) return Results.Forbid();
            var (order, created) = await repo.CreateOrderAsync(body with { UserId = authenticatedId }, ct);
            if (!created) return Results.Ok(order);
            log.LogInformation("OrderCreated {OrderId} {LineCount} {Amount}", order.Id, order.Items.Count, order.TotalEur);
            return Results.Created($"/api/orders/{order.OrderNumber}", order);
        }).RequireRateLimiting("Order");
        api.MapPatch("/orders/{id:int}/status", async (int id, UpdateOrderStatusRequest body, PizzaRepository repo,
            ClaimsPrincipal user, ILogger<PizzaRepository> log, CancellationToken ct) =>
        {
            var order = await repo.ChangeOrderAsync(id, null, body.Status, body.Note,
                user.IsInRole("Admin") ? "Admin" : "Kitchen", UserId(user), null, ct);
            if (order is not null) log.LogInformation("OrderStatusChanged {OrderId} {Status}", id, order.Status);
            return Found(order);
        }).RequireAuthorization("Staff");
        api.MapPost("/orders/{orderNumber}/cancel", async (string orderNumber, ResetRequest body, PizzaRepository repo,
            ClaimsPrincipal user, ILogger<PizzaRepository> log, CancellationToken ct) =>
        {
            var email = string.IsNullOrWhiteSpace(body.Email) ? null : Input.Email(body.Email);
            var order = await repo.ChangeOrderAsync(null, orderNumber, "Cancelled", null, "Customer", UserId(user), email, ct);
            if (order is null) return Results.NotFound(new { error = "Заказ не найден. Проверьте номер и email оформления." });
            log.LogInformation("OrderCancelled {OrderId}", order.Id);
            return Results.Ok(PublicOrder(order));
        }).RequireRateLimiting("Account");
    }

    private static void MapAdmin(RouteGroupBuilder api)
    {
        var admin = api.MapGroup("/admin").RequireAuthorization("Admin");
        admin.MapGet("/stats", (PizzaRepository repo, CancellationToken ct) => repo.GetAdminStatsAsync(ct));
        admin.MapGet("/report.xlsx", async (PizzaRepository repo, CancellationToken ct) =>
            Results.File(ReportWorkbook.Create(await repo.GetAdminStatsAsync(ct)),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "crosta-report.xlsx"));
        admin.MapGet("/ingredients", (PizzaRepository repo, CancellationToken ct) => repo.GetIngredientsAsync(true, ct));
        admin.MapPost("/ingredients", async (IngredientRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SaveIngredientAsync(null, body, ct)));
        admin.MapPut("/ingredients/{id:int}", async (int id, IngredientRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SaveIngredientAsync(id, body, ct)));
        admin.MapGet("/promotions", (PizzaRepository repo, CancellationToken ct) => repo.GetPromotionsAsync(true, ct));
        admin.MapPost("/promotions", async (PromotionRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SavePromotionAsync(null, body, ct)));
        admin.MapPut("/promotions/{id:int}", async (int id, PromotionRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SavePromotionAsync(id, body, ct)));
        admin.MapPost("/promotions/{id:int}/notify", async (int id, PizzaRepository repo, IConfiguration config, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(config["Crosta:SmtpHost"]))
                return Results.Json(new { error = "Почтовый сервис пока недоступен." }, statusCode: 503);
            var queued = await repo.NotifyPromotionAsync(id, ct);
            return Results.Ok(new { queued });
        });
        admin.MapGet("/staff", (PizzaRepository repo, CancellationToken ct) => repo.GetStaffAsync(ct));
        admin.MapPost("/staff", async (StaffAccountRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SaveStaffAsync(null, body, ct)));
        admin.MapPut("/staff/{id:int}", async (int id, StaffAccountRequest body, PizzaRepository repo, CancellationToken ct) =>
            Found(await repo.SaveStaffAsync(id, body, ct)));
    }

    private static Task SignInAsync(HttpContext http, UserProfileDto user, Guid stamp) => http.SignInAsync(
        new ClaimsPrincipal(new ClaimsIdentity(
            [new(ClaimTypes.NameIdentifier, user.Id.ToString(CultureInfo.InvariantCulture)), new(ClaimTypes.Role, user.Role), new("stamp", stamp.ToString())],
            "Cookies")));

    private static int? UserId(ClaimsPrincipal user) =>
        int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    private static IResult Found<T>(T? record) where T : class =>
        record is null ? Results.NotFound(new { error = "Запись не найдена." }) : Results.Ok(record);

    private static OrderDetailDto PublicOrder(OrderDetailDto order) => order with
    {
        Id = 0, UserId = null, CustomerName = "", CustomerPhone = "", CustomerEmail = "", DeliveryAddress = "",
        CustomerComment = null, GdprConsentAccepted = false, MarketingOptIn = false,
        History = order.History.Select(entry => entry with { Note = OrderPricing.NextStatusLabel(entry.Status) }).ToList()
    };
}
