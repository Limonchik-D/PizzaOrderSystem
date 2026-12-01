using PizzaOrderSystem.Models;

namespace PizzaOrderSystem.Data;

public sealed partial class PizzaRepository
{
    public async Task<AdminStatsDto> GetAdminStatsAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        await using var summary = Command(tx, """
            SELECT count(*)::int,count(*) FILTER (WHERE status NOT IN ('Delivered','Cancelled'))::int,
                coalesce(sum(totaleur) FILTER (WHERE status='Delivered'),0),
                coalesce(sum(netsubtotaleur) FILTER (WHERE status='Delivered'),0),
                coalesce(sum(vatamounteur) FILTER (WHERE status='Delivered'),0),
                coalesce(round(avg(totaleur) FILTER (WHERE status='Delivered'),2),0),
                coalesce(round(avg(extract(epoch FROM updatedatutc-createdatutc)/60) FILTER (WHERE status='Delivered'),1),0),
                (SELECT coalesce(sum(deltaamount) FILTER (WHERE type IN ('Accrual','WelcomeBonus')),0) FROM bonustransactions),
                (SELECT coalesce(sum(-deltaamount) FILTER (WHERE type IN ('Redemption','Refund')),0) FROM bonustransactions)
            FROM orders
            """);
        var stats = (await ReadAsync(summary, r => new AdminStatsDto(r.GetInt32(0), r.GetInt32(1), r.GetDecimal(2),
            r.GetDecimal(3), r.GetDecimal(4), r.GetDecimal(5), r.GetDecimal(7), r.GetDecimal(8), [], [], r.GetDecimal(6)), ct)).Single();

        await using var byStatus = Command(tx, "SELECT status,count(*)::int FROM orders GROUP BY status ORDER BY count(*) DESC,status");
        stats.OrdersByStatus.AddRange(await ReadAsync(byStatus, r => new OrderStatusCountDto(r.GetString(0), r.GetInt32(1)), ct));

        await using var top = Command(tx, """
            SELECT oi.pizzaname,sum(oi.quantity)::int,sum(oi.linetotaleur)
            FROM orderitems oi JOIN orders o ON o.id=oi.orderid WHERE o.status='Delivered'
            GROUP BY oi.pizzaname ORDER BY sum(oi.quantity) DESC,sum(oi.linetotaleur) DESC,oi.pizzaname LIMIT 5
            """);
        stats.TopPizzas.AddRange(await ReadAsync(top, r => new TopPizzaDto(r.GetString(0), r.GetInt32(1), r.GetDecimal(2)), ct));
        await tx.CommitAsync(ct);
        return stats;
    }
}
