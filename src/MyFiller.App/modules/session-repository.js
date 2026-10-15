var DRE = DRE || {};
DRE.SessionRepository = DRE.SessionRepository || {};


(function (context) {
  var SESSION_STORAGE_KEY = "SESSION-STORAGE-KEY";

  async function save(sessionData) {
    if (!sessionData) {
      return;
    }

    await chrome.storage.local.set({ [SESSION_STORAGE_KEY]: sessionData });
  }

  async function load() {
    const result = await chrome.storage.local.get([SESSION_STORAGE_KEY]);
    const sessionData = result[SESSION_STORAGE_KEY];

    return sessionData || [];
  }
  
  // Public functions
  context.load = load;
  context.save = save;
})(DRE.SessionRepository);
