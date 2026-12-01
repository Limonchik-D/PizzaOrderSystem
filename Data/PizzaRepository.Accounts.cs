using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using PizzaOrderSystem.Models;
using PizzaOrderSystem.Services;

namespace PizzaOrderSystem.Data;

public sealed partial class PizzaRepository
{
    private static readonly PasswordHasher<string> Passwords = new();
    private const string UserColumns = "id,email,fullname,phone,defaultaddress,role,bonusbalance,createdatutc";

    private static UserProfileDto ReadUser(NpgsqlDataReader r) =>
        new(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetDecimal(6), Utc(r, 7));

    private static async Task SeedAccountAsync(NpgsqlTransaction tx, string email, string password, string name,
        string phone, string role, CancellationToken ct)
    {
        await using var exists = Command(tx, "SELECT 1 FROM users WHERE lower(email) = @email", ("email", email));
        if (await exists.ExecuteScalarAsync(ct) is not null) return;
        await InsertAccountAsync(tx, email, password, name, phone, "", role, true, ct);
    }

    private static async Task<(UserProfileDto User, Guid Stamp)> InsertAccountAsync(NpgsqlTransaction tx, string email,
        string password, string name, string phone, string address, string role, bool active, CancellationToken ct)
    {
        var welcome = role == "Customer" ? 5m : 0m;
        await using var cmd = Command(tx, $"""
            INSERT INTO users (email,passwordhash,fullname,phone,defaultaddress,role,bonusbalance,isactive)
            VALUES (@email,@hash,@name,@phone,@address,@role,@welcome,@active) RETURNING {UserColumns}, securitystamp
            """, ("email", email), ("hash", Passwords.HashPassword(email, password)), ("name", name), ("phone", phone),
            ("address", address), ("role", role), ("welcome", welcome), ("active", active));
        var row = (await ReadAsync(cmd, r => (ReadUser(r), r.GetGuid(8)), ct)).Single();
        if (welcome > 0)
            await WriteBonusAsync(tx, row.Item1.Id, null, "WelcomeBonus", welcome, "Приветственные бонусы", ct);
        return row;
    }

    public async Task<(UserProfileDto User, Guid Stamp)> RegisterAsync(RegisterRequest request, CancellationToken ct)
    {
        var email = Input.Email(request.Email);
        var phone = Input.Phone(request.Phone);
        var password = Input.Password(request.Password);
        var name = Input.Required(request.FullName, 100, "Имя");
        var address = Input.Optional(request.DefaultAddress, 250, "Адрес") ?? "";
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var user = await InsertAccountAsync(tx, email, password, name, phone, address, "Customer", true, ct);
        await tx.CommitAsync(ct);
        return user;
    }

    public async Task<(UserProfileDto User, Guid Stamp)?> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var identity = Input.Optional(request.Email, 254, "Email или телефон");
        if (identity is null || request.Password is null || request.Password.Length > 128) return null;
        var byEmail = identity.Contains('@');
        identity = byEmail ? Input.Email(identity) : Input.Phone(identity);
        var field = byEmail ? "lower(email)" : "phone";
        await using var cmd = Query($"""
            SELECT {UserColumns},passwordhash,securitystamp FROM users WHERE isactive AND {field} = @identity
            """, ("identity", identity));
        var rows = await ReadAsync(cmd, r => (User: ReadUser(r), Hash: r.GetString(8), Stamp: r.GetGuid(9)), ct);
        if (rows.Count == 0) return null;
        var row = rows[0];
        return Passwords.VerifyHashedPassword(row.User.Email, row.Hash, request.Password) == PasswordVerificationResult.Failed
            ? null : (row.User, row.Stamp);
    }

    public async Task<bool> IsSessionValidAsync(int id, Guid stamp, CancellationToken ct)
    {
        await using var cmd = Query("SELECT 1 FROM users WHERE id=@id AND isactive AND securitystamp=@stamp",
            ("id", id), ("stamp", stamp));
        return await cmd.ExecuteScalarAsync(ct) is not null;
    }

    public async Task<UserProfileDto?> GetUserAsync(int id, CancellationToken ct)
    {
        await using var cmd = Query($"SELECT {UserColumns} FROM users WHERE id=@id AND isactive", ("id", id));
        return (await ReadAsync(cmd, ReadUser, ct)).SingleOrDefault();
    }

    public async Task<UserProfileDto?> UpdateProfileAsync(int id, UpdateProfileRequest request, CancellationToken ct)
    {
        await using var cmd = Query($"""
            UPDATE users SET fullname=@name,phone=@phone,defaultaddress=@address WHERE id=@id AND isactive
            RETURNING {UserColumns}
            """, ("id", id), ("name", Input.Required(request.FullName, 100, "Имя")),
            ("phone", Input.Phone(request.Phone)), ("address", Input.Optional(request.DefaultAddress, 250, "Адрес") ?? ""));
        return (await ReadAsync(cmd, ReadUser, ct)).SingleOrDefault();
    }

    public async Task<ProfileDetailsDto?> GetProfileAsync(int id, CancellationToken ct)
    {
        var user = await GetUserAsync(id, ct);
        if (user is null) return null;
        await using var cmd = Query("""
            SELECT id,userid,ordernumber,type,deltaamount,description,createdatutc
            FROM bonustransactions WHERE userid=@id ORDER BY id DESC LIMIT 100
            """, ("id", id));
        var bonuses = await ReadAsync(cmd, r => new BonusTransactionDto(r.GetInt32(0), r.GetInt32(1), TextOrNull(r, 2),
            r.GetString(3), r.GetDecimal(4), r.GetString(5), Utc(r, 6)), ct);
        return new(user, bonuses, await GetOrdersAsync(null, id, ct));
    }

    public async Task RequestResetAsync(ResetRequest request, CancellationToken ct)
    {
        var email = Input.Email(request.Email);
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var user = Command(tx, "SELECT id FROM users WHERE lower(email)=@email AND isactive FOR UPDATE", ("email", email));
        if (await user.ExecuteScalarAsync(ct) is not int id) return;

        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await using var reset = Command(tx, """
            UPDATE passwordresets SET usedatutc=now() WHERE userid=@id AND usedatutc IS NULL;
            INSERT INTO passwordresets(tokenhash,userid,expiresatutc) VALUES (@hash,@id,now()+interval '30 minutes')
            """, ("hash", TokenHash(token)), ("id", id));
        await reset.ExecuteNonQueryAsync(ct);
        var link = $"{(config["Crosta:PublicUrl"] ?? "").TrimEnd('/')}/#reset={token}";
        await QueueMailAsync(tx, email, "CROSTA · Сброс пароля",
            $"Ссылка действует 30 минут: {link}\nЕсли вы не запрашивали смену пароля, проигнорируйте письмо.", ct);
        await tx.CommitAsync(ct);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct)
    {
        var password = Input.Password(request.Password);
        var token = Input.Required(request.Token, 64, "Код восстановления");
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var hash = TokenHash(token);
        await using var lookup = Command(tx, """
            SELECT u.id FROM users u JOIN passwordresets p ON p.userid=u.id
            WHERE p.tokenhash=@hash AND u.isactive FOR UPDATE OF u
            """, ("hash", hash));
        if (await lookup.ExecuteScalarAsync(ct) is not int id)
            throw new BusinessException("Ссылка восстановления недействительна или устарела.");
        await using var take = Command(tx, """
            UPDATE passwordresets SET usedatutc=now()
            WHERE tokenhash=@hash AND usedatutc IS NULL AND expiresatutc>now()
            """, ("hash", hash));
        if (await take.ExecuteNonQueryAsync(ct) != 1)
            throw new BusinessException("Ссылка восстановления недействительна или устарела.");
        await using var user = Command(tx, """
            UPDATE users SET passwordhash=@password,securitystamp=gen_random_uuid() WHERE id=@id
            """, ("password", Passwords.HashPassword("", password)), ("id", id));
        await user.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<List<StaffAccountDto>> GetStaffAsync(CancellationToken ct)
    {
        await using var cmd = Query("SELECT id,fullname,email,role,isactive FROM users WHERE role IN ('Admin','Kitchen') ORDER BY id");
        return await ReadAsync(cmd, r => new StaffAccountDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetBoolean(4)), ct);
    }

    public async Task<StaffAccountDto?> SaveStaffAsync(int? id, StaffAccountRequest request, CancellationToken ct)
    {
        var email = Input.Email(request.Email);
        var name = Input.Required(request.FullName, 100, "Имя сотрудника");
        if (id is null)
        {
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var tx = await connection.BeginTransactionAsync(ct);
            var (user, _) = await InsertAccountAsync(tx, email, Input.Password(request.Password), name, "", "",
                "Kitchen", request.IsActive, ct);
            await tx.CommitAsync(ct);
            return new(user.Id, name, email, user.Role, request.IsActive);
        }
        var hash = string.IsNullOrEmpty(request.Password) ? null : Passwords.HashPassword(email, Input.Password(request.Password));
        await using var cmd = Query("""
            UPDATE users SET email=@email, fullname=@name, isactive=@active, securitystamp=gen_random_uuid(),
            passwordhash=coalesce(@hash,passwordhash) WHERE id=@id AND role='Kitchen'
            RETURNING id,fullname,email,role,isactive
            """, ("email", email), ("name", name), ("active", request.IsActive), ("hash", hash), ("id", id));
        return (await ReadAsync(cmd, r => new StaffAccountDto(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetBoolean(4)), ct))
            .SingleOrDefault();
    }

    private static string TokenHash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
