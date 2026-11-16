var DRE = DRE || {};
DRE.ValuesListRepository = DRE.ValuesListRepository || {};

(function (context) {
  const STORAGE_KEY = "VALUES-LISTS";

  function getNew() {
    return {
      id: crypto.randomUUID(),
      name: "",
      values: []
    };
  }

  async function getAll() {
    const result = await chrome.storage.local.get([STORAGE_KEY]);
    const lists = result[STORAGE_KEY];
    return Array.isArray(lists) ? lists : [];
  }

  async function setAll(lists) {
    await chrome.storage.local.set({ [STORAGE_KEY]: lists });
  }

  async function findById(id) {
    if (!id) {
      return null;
    }

    const lists = await getAll();
    return lists.find(list => list.id === id) || null;
  }

  async function upsert(list) {
    if (!list) {
      return;
    }

    const lists = await getAll();
    await setAll([...lists.filter(item => item.id !== list.id), list]);
  }

  async function remove(id) {
    const lists = await getAll();
    await setAll(lists.filter(list => list.id !== id));
  }

  context.getAll = getAll;
  context.setAll = setAll;
  context.findById = findById;
  context.getNew = getNew;
  context.upsert = upsert;
  context.remove = remove;
})(DRE.ValuesListRepository);
