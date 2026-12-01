\set ON_ERROR_STOP on
\timing off
BEGIN;
-- Исходные условия: одинаковые данные, результат и сессия PostgreSQL.
CREATE TEMP TABLE benchmark_catalog AS
SELECT g AS id,
       CASE WHEN g%1000=0 THEN 'ДЕМО Маргарита '||g ELSE 'Пицца-'||g END AS name,
       CASE WHEN g%2200=0 THEN 'Маргарита базилик' ELSE 'Моцарелла' END AS ingredients,
       true AS isavailable
FROM generate_series(1,100000) AS g;
ANALYZE benchmark_catalog;
CREATE TEMP TABLE benchmark_results(label text, ms double precision);
DO $$
DECLARE i integer; started timestamptz;
BEGIN
  FOR i IN 0..30 LOOP
    started := clock_timestamp();
    PERFORM id FROM benchmark_catalog WHERE isavailable AND (name ILIKE '%маргарита%' OR ingredients ILIKE '%маргарита%') ORDER BY id;
    IF i > 0 THEN INSERT INTO benchmark_results VALUES ('Поиск без индекса', extract(epoch FROM clock_timestamp()-started)*1000); END IF;
  END LOOP;
END$$;
CREATE INDEX ON benchmark_catalog USING gin (name gin_trgm_ops) WHERE isavailable;
CREATE INDEX ON benchmark_catalog USING gin (ingredients gin_trgm_ops) WHERE isavailable;
ANALYZE benchmark_catalog;
DO $$
DECLARE i integer; started timestamptz;
BEGIN
  FOR i IN 0..30 LOOP
    started := clock_timestamp();
    PERFORM id FROM benchmark_catalog WHERE isavailable AND (name ILIKE '%маргарита%' OR ingredients ILIKE '%маргарита%') ORDER BY id;
    IF i > 0 THEN INSERT INTO benchmark_results VALUES ('Поиск с GIN', extract(epoch FROM clock_timestamp()-started)*1000); END IF;
  END LOOP;
END$$;
SELECT label,count(*) AS samples,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms)::numeric,3) AS p50_ms,
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms)::numeric,3) AS p95_ms
FROM benchmark_results GROUP BY label ORDER BY label;
EXPLAIN (ANALYZE, BUFFERS)
SELECT id FROM benchmark_catalog WHERE isavailable AND (name ILIKE '%маргарита%' OR ingredients ILIKE '%маргарита%') ORDER BY id;
ROLLBACK;
