import pg from "pg";

export const pool = new pg.Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgres://docdesk:docdesk@localhost:5432/docdesk",
});

// pgvector accepts the text form "[0.1,0.2,...]"
export const toVector = (v: number[]) => `[${v.join(",")}]`;
