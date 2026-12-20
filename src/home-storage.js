const FAVORITE_FOLDERS_KEY = "pdfFavoriteFolders.v1";
const RECENT_FILES_KEY = "pdfRecentFiles.v1";
const DEFAULT_RECENT_FILES_LIMIT = 10;
const RECENT_FILES_LIMIT_KEY = "pdfRecentFilesLimit.v1";

function normalizeFolders(data) {
  if (!Array.isArray(data)) return [];
  return data
    .filter((folder) => folder && typeof folder === "object")
    .map((folder) => {
      const name = typeof folder.name === "string" && folder.name.trim() ? folder.name.trim() : "Folder";
      const id = typeof folder.id === "string" && folder.id ? folder.id : `folder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const files = Array.isArray(folder.files)
        ? folder.files.filter((file) => typeof file === "string" && file)
        : [];
      const sourcePath = typeof folder.sourcePath === "string" && folder.sourcePath ? folder.sourcePath : "";
      const sortMode = typeof folder.sortMode === "string" && folder.sortMode ? folder.sortMode : "name-asc";
      const color = typeof folder.color === "string" && /^#[0-9a-fA-F]{6}$/.test(folder.color) ? folder.color : "";
      return { id, name, files: [...new Set(files)], sourcePath, sortMode, color };
    });
}

export function getFavoriteFolders() {
  try {
    const raw = localStorage.getItem(FAVORITE_FOLDERS_KEY);
    return normalizeFolders(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

export function saveFavoriteFolders(folders) {
  try {
    localStorage.setItem(FAVORITE_FOLDERS_KEY, JSON.stringify(normalizeFolders(folders)));
  } catch {}
}

export function createFavoriteFolder(name = "New folder", sourcePath = "") {
  const folders = getFavoriteFolders();
  const folder = {
    id: `folder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: typeof name === "string" && name.trim() ? name.trim() : "New folder",
    files: [],
    sourcePath: typeof sourcePath === "string" ? sourcePath : "",
    sortMode: "name-asc",
    color: "",
  };
  folders.push(folder);
  saveFavoriteFolders(folders);
  return folder;
}

export function setFavoriteFolderColor(id, color) {
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  folder.color = typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color) ? color : "";
  saveFavoriteFolders(folders);
  return folders;
}

export function setFavoriteFolderFiles(id, files) {
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  folder.files = Array.isArray(files)
    ? [...new Set(files.filter((file) => typeof file === "string" && file))]
    : [];
  saveFavoriteFolders(folders);
  return folders;
}

export function renameFavoriteFolder(id, name) {
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  folder.name = typeof name === "string" && name.trim() ? name.trim() : folder.name;
  saveFavoriteFolders(folders);
  return folders;
}

export function setFavoriteFolderSortMode(id, sortMode) {
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  folder.sortMode = typeof sortMode === "string" && sortMode ? sortMode : folder.sortMode || "name-asc";
  saveFavoriteFolders(folders);
  return folders;
}

export function deleteFavoriteFolder(id) {
  const folders = getFavoriteFolders().filter((item) => item.id !== id);
  saveFavoriteFolders(folders);
  return folders;
}

export function addFileToFavoriteFolder(id, path) {
  if (typeof path !== "string" || !path) return getFavoriteFolders();
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  if (!folder.files.includes(path)) folder.files.push(path);
  saveFavoriteFolders(folders);
  return folders;
}

export function removeFileFromFavoriteFolder(id, path) {
  const folders = getFavoriteFolders();
  const folder = folders.find((item) => item.id === id);
  if (!folder) return folders;
  folder.files = folder.files.filter((file) => file !== path);
  saveFavoriteFolders(folders);
  return folders;
}

export function getRecentFilesLimit() {
  try {
    const raw = localStorage.getItem(RECENT_FILES_LIMIT_KEY);
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 1 && n <= 100) return n;
  } catch {}
  return DEFAULT_RECENT_FILES_LIMIT;
}

export function getDefaultRecentFilesLimit() {
  return DEFAULT_RECENT_FILES_LIMIT;
}

export function getRecentFiles() {
  try {
    const raw = localStorage.getItem(RECENT_FILES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string" && x) : [];
  } catch {
    return [];
  }
}

export function saveRecentFiles(files) {
  const limit = getRecentFilesLimit();
  const next = Array.isArray(files)
    ? files.filter((x) => typeof x === "string" && x).slice(0, limit)
    : [];
  try {
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(next));
  } catch {}
}

export function addRecentFile(path) {
  if (typeof path !== "string" || !path) return;
  const files = getRecentFiles().filter((p) => p !== path);
  files.unshift(path);
  saveRecentFiles(files);
}

export function removeRecentFile(path) {
  if (typeof path !== "string" || !path) return;
  const files = getRecentFiles().filter((item) => item !== path);
  saveRecentFiles(files);
}
