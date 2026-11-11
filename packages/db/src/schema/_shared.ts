import { timestamp, uuid } from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";

/** Primary key: UUIDv7 generated in the app (time-ordered, also usable offline on the client). */
export const id = () =>
  uuid()
    .primaryKey()
    .$defaultFn(() => uuidv7());

export const newId = () => uuidv7();

export const ts = () => timestamp({ withTimezone: true });
export const createdAt = () => ts().notNull().defaultNow();
export const updatedAt = () =>
  ts()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Dimensions of the local multilingual embedding model (multilingual-e5-small). */
export const EMBEDDING_DIMENSIONS = 384;
