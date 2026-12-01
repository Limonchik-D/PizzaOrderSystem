using System.Diagnostics;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using Npgsql;
using PizzaOrderSystem.Controllers;
using PizzaOrderSystem.Data;
using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;

var builder = WebApplication.CreateBuilder(args);
var connectionString = builder.Configuration.GetConnectionString("Crosta")
    ?? throw new InvalidOperationException("Задайте ConnectionStrings__Crosta или запустите профиль Crosta.");
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connectionString));
builder.Services.AddSingleton<PizzaRepository>();
if (!string.IsNullOrWhiteSpace(builder.Configuration["Crosta:SmtpHost"]))
    builder.Services.AddHostedService<MailOutbox>();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "crosta-session";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = 401; return Task.CompletedTask; };
    options.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = 403; return Task.CompletedTask; };
    options.Events.OnValidatePrincipal = async ctx =>
    {
        var repo = ctx.HttpContext.RequestServices.GetRequiredService<PizzaRepository>();
        if (!int.TryParse(ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            || !Guid.TryParse(ctx.Principal?.FindFirstValue("stamp"), out var stamp)
            || !await repo.IsSessionValidAsync(id, stamp, ctx.HttpContext.RequestAborted))
            ctx.RejectPrincipal();
    };
});
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("Staff", policy => policy.RequireRole("Admin", "Kitchen"));
    options.AddPolicy("Admin", policy => policy.RequireRole("Admin"));
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddPolicy("Account", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
    options.AddPolicy("Order", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 90, Window = TimeSpan.FromMinutes(1) }));
});
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);

var app = builder.Build();
app.Lifetime.ApplicationStarted.Register(() => app.Logger.LogInformation("ApplicationStarted"));
app.Lifetime.ApplicationStopping.Register(() => app.Logger.LogInformation("ApplicationStopping"));
try
{
    await app.Services.GetRequiredService<PizzaRepository>().InitializeAsync(app.Lifetime.ApplicationStopping);
}
catch (Exception ex)
{
    app.Logger.LogCritical(ex, "DatabaseInitializationFailed");
    throw;
}

app.Use(async (context, next) =>
{
    var clock = Stopwatch.StartNew();
    try
    {
        await next(context);
    }
    catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested) { }
    catch (Exception ex) when (!context.Response.HasStarted)
    {
        context.Response.Clear();
        var (status, message) = ex switch
        {
            BusinessException => (400, ex.Message),
            BadHttpRequestException bad => (bad.StatusCode, "Проверьте поля запроса."),
            PostgresException pg when pg.SqlState == PostgresErrorCodes.UniqueViolation => (409, "Такая запись уже существует."),
            NpgsqlException => (503, "База данных временно недоступна."),
            _ => (500, "Ошибка сервера. Повторите попытку.")
        };
        if (status >= 500) app.Logger.LogError(ex, "RequestFailed {TraceId}", context.TraceIdentifier);
        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(new { error = message }, context.RequestAborted);
    }
    finally
    {
        if (context.Request.Path.StartsWithSegments("/api"))
            app.Logger.LogInformation("ApiRequest {Method} {Route} {Status} {ElapsedMs:F2}ms",
                context.Request.Method, (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "/api",
                context.Response.StatusCode, clock.Elapsed.TotalMilliseconds);
    }
});
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapCrostaApi();
await app.RunAsync();
