/**
 * Storage contract.
 *
 * Everything above this file talks to `ProjectRepository` and never to
 * IndexedDB directly, so swapping in a server-backed adapter is a contained
 * change: implement this interface and hand it to `setRepository`.
 */

import type { Id, Project, ProjectMeta, Revision } from "@/types/domain";

export interface ProjectRepository {
  listProjects(includeArchived: boolean): Promise<ProjectMeta[]>;
  getProject(id: Id): Promise<Project | undefined>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: Id): Promise<void>;

  /** Image bytes live apart from the document so projects stay small to load. */
  putImage(id: Id, blob: Blob): Promise<void>;
  getImage(id: Id): Promise<Blob | undefined>;
  deleteImage(id: Id): Promise<void>;

  listRevisions(projectId: Id): Promise<Array<Omit<Revision, "snapshot">>>;
  putRevision(revision: Revision): Promise<void>;
  getRevision(id: Id): Promise<Revision | undefined>;

  getSetting<T>(key: string): Promise<T | undefined>;
  putSetting<T>(key: string, value: T): Promise<void>;
}

let active: ProjectRepository | null = null;

export function setRepository(repo: ProjectRepository): void {
  active = repo;
}

export function repository(): ProjectRepository {
  if (!active) throw new Error("لم يُهيّأ مخزن البيانات بعد.");
  return active;
}
