require('dotenv').config();
const { Client } = require('pg');

async function run() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    await client.query('BEGIN');
    await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');

    await client.query(`
      CREATE TABLE IF NOT EXISTS academic_resources (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(120) NOT NULL UNIQUE,
        quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Sede del recurso. El nombre solo se repite entre sedes distintas.
    await client.query(
      'ALTER TABLE academic_resources ADD COLUMN IF NOT EXISTS location VARCHAR(40)',
    );
    await client.query(
      'ALTER TABLE academic_resources DROP CONSTRAINT IF EXISTS academic_resources_name_key',
    );
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_resources_location_name
      ON academic_resources (COALESCE(location, ''), name)
    `);
    await client.query(`
      UPDATE academic_resources resource
      SET location = CASE resource.location
        WHEN '1794' THEN 'López Cotilla'
        WHEN '1905' THEN 'Américas'
        WHEN '71A' THEN 'Medicina'
        WHEN 'Pantallas' THEN 'López Cotilla'
      END
      WHERE resource.location IN ('1794', '1905', '71A', 'Pantallas')
        AND NOT EXISTS (
          SELECT 1
          FROM academic_resources existing
          WHERE existing.id <> resource.id
            AND existing.name = resource.name
            AND existing.location = CASE resource.location
              WHEN '1794' THEN 'López Cotilla'
              WHEN '1905' THEN 'Américas'
              WHEN '71A' THEN 'Medicina'
              WHEN 'Pantallas' THEN 'López Cotilla'
            END
        )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS academic_resource_reservations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        resource_id UUID NOT NULL REFERENCES academic_resources(id) ON DELETE RESTRICT,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        start_at TIMESTAMPTZ NOT NULL,
        end_at TIMESTAMPTZ NOT NULL,
        class_name VARCHAR(120) NOT NULL,
        notes VARCHAR(500),
        status VARCHAR(16) NOT NULL DEFAULT 'confirmed'
          CHECK (status IN ('confirmed', 'cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT academic_resource_reservation_valid_interval
          CHECK (end_at > start_at)
      )
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_academic_reservations_resource_period
      ON academic_resource_reservations (resource_id, start_at, end_at)
      WHERE status = 'confirmed'
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_academic_reservations_user_period
      ON academic_resource_reservations (user_id, start_at)
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS academic_print_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        requested_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 500),
        needed_by DATE NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        mime_type VARCHAR(120) NOT NULL,
        file_size INTEGER NOT NULL CHECK (file_size > 0),
        file_data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(
      'ALTER TABLE academic_print_requests ADD COLUMN IF NOT EXISTS needed_by DATE',
    );
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_academic_print_requests_created
      ON academic_print_requests (created_at ASC)
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS academic_resource_seed_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        seeded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const seedState = await client.query(`
      INSERT INTO academic_resource_seed_state (id)
      VALUES (1)
      ON CONFLICT DO NOTHING
      RETURNING id
    `);

    if (seedState.rowCount > 0) {
      await client.query(
        `
          INSERT INTO academic_resources (name, quantity)
          VALUES
            ('Cabina', 1),
            ('Cabina de grabación', 1),
            ('Kahoot', 1)
          ON CONFLICT DO NOTHING
        `,
      );

      await client.query(
        `
          INSERT INTO academic_resources (name, location, quantity)
          VALUES
            ('Cubículo 1', 'López Cotilla', 1),
            ('Cubículo 2', 'López Cotilla', 1),
            ('Cubículo 3', 'López Cotilla', 1),
            ('Cubículo 1', 'Medicina', 1),
            ('Cubículo 2', 'Medicina', 1),
            ('Cubículo 3', 'Medicina', 1),
            ('Cubículo 4', 'Medicina', 1),
            ('Cubículo 1', 'Américas', 1),
            ('Cubículo Américas', 'Américas', 1)
          ON CONFLICT DO NOTHING
        `,
      );

      const screens = await client.query(
        `
          INSERT INTO academic_resources (name, location, quantity)
          VALUES
            ('Piso 1 · Pantalla 1', 'López Cotilla', 1),
            ('Piso 1 · Pantalla 2', 'López Cotilla', 1),
            ('Piso 2 · Pantalla 1', 'López Cotilla', 1),
            ('Piso 2 · Pantalla 2', 'López Cotilla', 1)
          ON CONFLICT DO NOTHING
        `,
      );
      // Al crear las pantallas por piso se oculta, una sola vez, la genérica sin reservas.
      if (screens.rowCount > 0) {
        await client.query(`
          UPDATE academic_resources SET is_active = FALSE
          WHERE name = 'Pantalla' AND location IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM academic_resource_reservations r
              WHERE r.resource_id = academic_resources.id
            )
        `);
      }
    }

    await client.query('COMMIT');
    console.log('DB_OK: academic resource reservations ready');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

module.exports = { run };

if (require.main === module) {
  run().catch((error) => {
    console.error('DB_ERR:', error.message);
    process.exit(1);
  });
}
