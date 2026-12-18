import type { Hierarchy, ListOption } from '../types';

/** Aplana la jerarquía Space > Folder > List en opciones con su ruta. */
export function flattenLists(hierarchy: Hierarchy | null): ListOption[] {
  if (!hierarchy) return [];
  const out: ListOption[] = [];
  for (const space of hierarchy.spaces) {
    for (const list of space.lists) {
      out.push({ id: list.id, name: list.name, spaceId: space.id, spaceName: space.name, folderId: null, folderName: null });
    }
    for (const folder of space.folders) {
      for (const list of folder.lists) {
        out.push({
          id: list.id,
          name: list.name,
          spaceId: space.id,
          spaceName: space.name,
          folderId: folder.id,
          folderName: folder.hidden ? null : folder.name,
        });
      }
    }
  }
  return out;
}

export function findList(hierarchy: Hierarchy | null, listId: string | null): ListOption | null {
  if (!listId) return null;
  return flattenLists(hierarchy).find((l) => l.id === listId) ?? null;
}

/** Normaliza texto para búsquedas sin distinguir mayúsculas ni acentos. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}
