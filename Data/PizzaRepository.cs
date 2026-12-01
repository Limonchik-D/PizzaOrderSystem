using System.Globalization;
using Npgsql;
using NpgsqlTypes;
using PizzaOrderSystem.Models;

namespace PizzaOrderSystem.Data;

public sealed partial class PizzaRepository(NpgsqlDataSource db, IConfiguration config, IWebHostEnvironment environment)
{
    public async Task InitializeAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var metadata = Command(tx, """
            SELECT pg_advisory_xact_lock(249108623);
            CREATE TABLE IF NOT EXISTS crosta_schema (version integer PRIMARY KEY);
            """);
        await metadata.ExecuteNonQueryAsync(ct);
        await using var version = Command(tx, "SELECT 1 FROM crosta_schema WHERE version = 1");
        if (await version.ExecuteScalarAsync(ct) is null)
        {
            var path = Path.Combine(environment.ContentRootPath, "Database", "schema_and_seed.sql");
            await using var schema = Command(tx, await File.ReadAllTextAsync(path, ct));
            await schema.ExecuteNonQueryAsync(ct);
            await using var installed = Command(tx, "INSERT INTO crosta_schema VALUES (1)");
            await installed.ExecuteNonQueryAsync(ct);
        }

        if (environment.IsDevelopment() && config.GetValue<bool>("Crosta:SeedDemoAccounts"))
        {
            await SeedAccountAsync(tx, "david@crosta.eu", "User123!", "Давид Махвиладзе", "+37300000001", "Customer", ct);
            await SeedAccountAsync(tx, "admin@crosta.eu", "Admin123!", "Менеджер смены", "+37300000002", "Admin", ct);
            await SeedAccountAsync(tx, "kitchen@crosta.eu", "Kitchen123!", "Оператор кухни", "+37300000003", "Kitchen", ct);
        }

        await tx.CommitAsync(ct);
    }

    private static NpgsqlCommand Command(NpgsqlTransaction tx, string sql, params (string Name, object? Value)[] args)
        => Bind(new NpgsqlCommand(sql, tx.Connection, tx), args);

    private NpgsqlCommand Query(string sql, params (string Name, object? Value)[] args)
        => Bind(db.CreateCommand(sql), args);

    private static NpgsqlCommand Bind(NpgsqlCommand cmd, (string Name, object? Value)[] args)
    {
        foreach (var (name, value) in args)
        {
            if (value is null)
                cmd.Parameters.Add(name, NpgsqlDbType.Unknown).Value = DBNull.Value;
            else
                cmd.Parameters.AddWithValue(name, value);
        }
        return cmd;
    }

    private static async Task<List<T>> ReadAsync<T>(NpgsqlCommand cmd, Func<NpgsqlDataReader, T> read, CancellationToken ct)
    {
        var rows = new List<T>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            rows.Add(read(reader));
        return rows;
    }

    private static string Utc(NpgsqlDataReader r, int i) => r.GetDateTime(i).ToString("O", CultureInfo.InvariantCulture);
    private static string? TextOrNull(NpgsqlDataReader r, int i) => r.IsDBNull(i) ? null : r.GetString(i);
    private static int? IntOrNull(NpgsqlDataReader r, int i) => r.IsDBNull(i) ? null : r.GetInt32(i);

    private static async Task QueueMailAsync(NpgsqlTransaction tx, string recipient, string subject, string body, CancellationToken ct)
    {
        await using var cmd = Command(tx, "INSERT INTO mailoutbox(recipient,subject,body) VALUES (@recipient,@subject,@body)",
            ("recipient", recipient), ("subject", subject), ("body", body));
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
