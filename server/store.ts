import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    if (file !== ":memory:")
      fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS room(id INTEGER PRIMARY KEY CHECK(id=1),snapshot TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,game TEXT NOT NULL,status TEXT NOT NULL,started_at INTEGER NOT NULL,finished_at INTEGER,result TEXT);
 CREATE TABLE IF NOT EXISTS rewards(match_id TEXT REFERENCES matches(id),player_id TEXT NOT NULL,points INTEGER NOT NULL CHECK(points=1),PRIMARY KEY(match_id,player_id));
 CREATE TABLE IF NOT EXISTS score_baselines(player_id TEXT PRIMARY KEY,points INTEGER NOT NULL);`);
  }
  load() {
    const row = this.db
      .prepare("SELECT snapshot FROM room WHERE id=1")
      .get() as any;
    return row ? JSON.parse(row.snapshot) : null;
  }
  loadRunning(id: string) {
    // A failed rollback may leave this connection reading uncommitted writes.
    if (this.db.isTransaction) return null;
    const saved = this.load();
    if (saved?.match?.id !== id) return null;
    return this.db
      .prepare("SELECT 1 FROM matches WHERE id=? AND status='running'")
      .get(id)
      ? saved
      : null;
  }
  save(snapshot: any) {
    this.db
      .prepare(
        "INSERT INTO room VALUES(1,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot",
      )
      .run(JSON.stringify(snapshot));
  }
  begin(id: string, game: string, now: number, snapshot: unknown) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "INSERT INTO matches(id,game,status,started_at) VALUES(?,?,?,?)",
        )
        .run(id, game, "running", now);
      this.save(snapshot);
      this.db.exec("COMMIT");
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }
  finish(
    id: string,
    status: "completed" | "cancelled",
    winners: string[],
    scores: any,
    now: number,
    snapshot: any,
  ) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.db
        .prepare(
          "UPDATE matches SET status=?,finished_at=?,result=? WHERE id=? AND status='running'",
        )
        .run(status, now, JSON.stringify({ winners, scores }), id);
      if (!result.changes) {
        this.db.exec("ROLLBACK");
        return false;
      }
      if (status === "completed")
        for (const p of winners)
          this.db.prepare("INSERT INTO rewards VALUES(?,?,1)").run(id, p);
      this.save(snapshot);
      this.db.exec("COMMIT");
      return Number(result.changes) > 0;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }
  points(id: string) {
    return Number(
      (
        this.db
          .prepare(
            "SELECT COALESCE((SELECT SUM(points) FROM rewards WHERE player_id=?),0) - COALESCE((SELECT points FROM score_baselines WHERE player_id=?),0) AS n",
          )
          .get(id, id) as any
      ).n,
    );
  }
  resetScores(snapshot: any) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec(`INSERT INTO score_baselines(player_id,points)
        SELECT player_id,SUM(points) FROM rewards GROUP BY player_id
        ON CONFLICT(player_id) DO UPDATE SET points=excluded.points;`);
      this.save(snapshot);
      this.db.exec("COMMIT");
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }
  history() {
    return this.db
      .prepare(
        "SELECT id,game,status,started_at,finished_at,result FROM matches ORDER BY started_at DESC LIMIT 30",
      )
      .all()
      .map((r: any) => ({
        ...r,
        result: r.result ? JSON.parse(r.result) : null,
      }));
  }
  close() {
    this.db.close();
  }
}
