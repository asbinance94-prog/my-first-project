/**
 * IndexedDB adapter.
 *
 * IndexedDB is the durable choice here rather than localStorage: it survives
 * reloads and browser restarts, stores image Blobs natively instead of inflating
 * them ~33% as base64 data URLs, and is transactional. Storage is per-browser —
 * see README for the server-adapter seam if the data needs to follow the user
 * across devices.
 */

import { openDB, type IDBPDatabase } from "idb";
import type { Id, Project, ProjectMeta, Revision } from "@/types/domain";
import type { ProjectRepository } from "./repository";

const DB_NAME = "mashhad-studio";
const DB_VERSION = 1;

const STORE_PROJECTS = "projects";
const STORE_IMAGES = "images";
const STORE_REVISIONS = "revisions";
const STORE_SETTINGS = "settings";

/** How many revisions to retain per project before the oldest are pruned. */
const REVISION_LIMIT = 30;

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = database.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
        if (!database.objectStoreNames.contains(STORE_IMAGES)) {
          database.createObjectStore(STORE_IMAGES);
        }
        if (!database.objectStoreNames.contains(STORE_REVISIONS)) {
          const store = database.createObjectStore(STORE_REVISIONS, { keyPath: "id" });
          store.createIndex("projectId", "projectId");
          store.createIndex("createdAt", "createdAt");
        }
        if (!database.objectStoreNames.contains(STORE_SETTINGS)) {
          database.createObjectStore(STORE_SETTINGS);
        }
      },
    });
  }
  return dbPromise;
}

/** Strips the runtime-only object URLs before anything is written to disk. */
function stripRuntimeFields(project: Project): Project {
  const clone: Project = structuredClone(project);
  for (const scene of clone.scenes) {
    for (const frame of scene.frames) {
      for (const img of frame.images) delete img.url;
    }
  }
  for (const character of clone.characters) {
    for (const img of character.images) delete img.url;
  }
  return clone;
}

export const indexedDbRepository: ProjectRepository = {
  async listProjects(includeArchived) {
    const all = (await (await db()).getAll(STORE_PROJECTS)) as Project[];
    return all
      .filter((p) => includeArchived || !p.archived)
      .map<ProjectMeta>((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        archived: p.archived,
        sceneCount: p.scenes.length,
        frameCount: p.scenes.reduce((n, s) => n + s.frames.length, 0),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async getProject(id) {
    return (await (await db()).get(STORE_PROJECTS, id)) as Project | undefined;
  },

  async saveProject(project) {
    await (await db()).put(STORE_PROJECTS, stripRuntimeFields(project));
  },

  async deleteProject(id) {
    const database = await db();

    // Collect the project's image keys before the document goes away, so the
    // blobs do not linger as orphans taking up quota.
    const project = (await database.get(STORE_PROJECTS, id)) as Project | undefined;
    const imageIds: Id[] = [];
    if (project) {
      for (const scene of project.scenes) {
        for (const frame of scene.frames) imageIds.push(...frame.images.map((i) => i.id));
      }
      for (const character of project.characters) {
        imageIds.push(...character.images.map((i) => i.id));
      }
    }

    const revisionIds = await database.getAllKeysFromIndex(STORE_REVISIONS, "projectId", id);

    const tx = database.transaction(
      [STORE_PROJECTS, STORE_IMAGES, STORE_REVISIONS],
      "readwrite",
    );
    await Promise.all([
      tx.objectStore(STORE_PROJECTS).delete(id),
      ...imageIds.map((imageId) => tx.objectStore(STORE_IMAGES).delete(imageId)),
      ...revisionIds.map((key) => tx.objectStore(STORE_REVISIONS).delete(key)),
      tx.done,
    ]);
  },

  async putImage(id, blob) {
    await (await db()).put(STORE_IMAGES, blob, id);
  },

  async getImage(id) {
    return (await (await db()).get(STORE_IMAGES, id)) as Blob | undefined;
  },

  async deleteImage(id) {
    await (await db()).delete(STORE_IMAGES, id);
  },

  async listRevisions(projectId) {
    const rows = (await (await db()).getAllFromIndex(
      STORE_REVISIONS,
      "projectId",
      projectId,
    )) as Revision[];
    return rows
      .map(({ id, projectId: pid, createdAt, label }) => ({
        id,
        projectId: pid,
        createdAt,
        label,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  async putRevision(revision) {
    const database = await db();
    await database.put(STORE_REVISIONS, {
      ...revision,
      snapshot: stripRuntimeFields(revision.snapshot),
    });

    // Keep the history bounded — a storyboard project can be large.
    const existing = (await database.getAllFromIndex(
      STORE_REVISIONS,
      "projectId",
      revision.projectId,
    )) as Revision[];
    if (existing.length > REVISION_LIMIT) {
      const stale = existing
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, existing.length - REVISION_LIMIT);
      await Promise.all(stale.map((r) => database.delete(STORE_REVISIONS, r.id)));
    }
  },

  async getRevision(id) {
    return (await (await db()).get(STORE_REVISIONS, id)) as Revision | undefined;
  },

  async getSetting<T>(key: string) {
    return (await (await db()).get(STORE_SETTINGS, key)) as T | undefined;
  },

  async putSetting<T>(key: string, value: T) {
    await (await db()).put(STORE_SETTINGS, value, key);
  },
};

/** Rough storage usage, shown in Settings so users can see what they are holding. */
export async function storageEstimate(): Promise<{ usedMb: number; quotaMb: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usedMb: usage / 1024 / 1024, quotaMb: quota / 1024 / 1024 };
}
