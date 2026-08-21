var DRE = DRE || {};
DRE.ActionSetRepository = DRE.ActionSetRepository || {};


(function (context) {
  var MAIN_PAGE_ACCOUNT = "MAIN-PAGE-ACCOUNT";

  async function findById(id) {
    if (!id) {
      return null;
    }

    const all = await getAll();
    const result = all.find(item => item.id === id);
    return result || null;
  }

  function getNew() {
    return {
      id: crypto.randomUUID(),
      isFavorite: false,
      name: "",
      pageUrl: "",
      pageSelector: "full-url",
      values: []
    };
  }

  async function upsert(pageSet) {
    if (!pageSet) {
      return;
    }

    let all = await DRE.ActionSetRepository.getAll();
    all = all.filter(item => item.id !== pageSet.id);
    all.push(pageSet);

    await DRE.ActionSetRepository.setAll(all);
  }

  async function getAll() {
    const result = await chrome.storage.local.get([MAIN_PAGE_ACCOUNT]);
    const fullData = result[MAIN_PAGE_ACCOUNT];

    if (!!fullData && Array.isArray(fullData)) {
      return fullData;
    }

    return [];
  }

  async function setAll(all) {
    await chrome.storage.local.set({ [MAIN_PAGE_ACCOUNT]: all });
  }

  async function pin(id) {
    const all = await getAll();

    const index = all.findIndex(item => item.id === id);
    if (index !== -1) {
      all[index].isFavorite = true;
      await setAll(all);
    }
  }

  async function unpin(id) {
    const all = await getAll();

    const index = all.findIndex(item => item.id === id);
    if (index !== -1) {
      all[index].isFavorite = false;
      await setAll(all);
    }
  }

  async function remove(id) {
    const fullData = await getAll();
    const newFullData = fullData.filter(item => item.id !== id);
    await setAll(newFullData);
  }


  // Public functions
  context.getAll = getAll;
  context.setAll = setAll;
  context.pin = pin;
  context.unpin = unpin;
  context.remove = remove;
  context.findById = findById;
  context.getNew = getNew;
  context.upsert = upsert;
})(DRE.ActionSetRepository);
