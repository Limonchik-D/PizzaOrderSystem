using System.Net;
using System.Net.Mail;
using Npgsql;

namespace PizzaOrderSystem.Services;

public sealed class MailOutbox(NpgsqlDataSource db, IConfiguration config, ILogger<MailOutbox> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(3));
        do
        {
            try
            {
                for (var i = 0; i < 20 && await DeliverAsync(stoppingToken); i++) { }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { log.LogWarning(ex, "MailOutboxUnavailable"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task<bool> DeliverAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await using var read = new NpgsqlCommand("""
            SELECT id,recipient,subject,body FROM mailoutbox
            WHERE sentatutc IS NULL AND nextattemptatutc<=now() AND attempts<8
            ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
            """, connection, tx);
        await using var row = await read.ExecuteReaderAsync(ct);
        if (!await row.ReadAsync(ct)) return false;
        var id = row.GetInt64(0);
        using var mail = new MailMessage(config["Crosta:MailFrom"] ?? "crosta@example.test", row.GetString(1),
            row.GetString(2), row.GetString(3));
        await row.CloseAsync();
        using var smtp = new SmtpClient(config["Crosta:SmtpHost"]!, config.GetValue("Crosta:SmtpPort", 25))
        {
            EnableSsl = config.GetValue<bool>("Crosta:SmtpUseTls")
        };
        if (config["Crosta:SmtpUser"] is { Length: > 0 } user)
            smtp.Credentials = new NetworkCredential(user, config["Crosta:SmtpPassword"]);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(8));

        var done = false;
        try
        {
            await smtp.SendMailAsync(mail, timeout.Token);
            done = true;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && ex is SmtpException or OperationCanceledException)
        {
            log.LogWarning("MailDeliveryDeferred {MailId} {ErrorType}", id, ex.GetType().Name);
        }

        var sql = done
            ? "UPDATE mailoutbox SET sentatutc=now(), body='' WHERE id=@id"
            : "UPDATE mailoutbox SET attempts=attempts+1, nextattemptatutc=now()+interval '30 seconds' * (attempts+1) WHERE id=@id";
        await using var write = new NpgsqlCommand(sql, connection, tx);
        write.Parameters.AddWithValue("id", id);
        await write.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
        return done;
    }
}
