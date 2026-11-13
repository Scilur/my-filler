const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const repositoryPath = path.join(
  __dirname,
  "..",
  "src",
  "MyFiller.App",
  "modules",
  "action-set-repository.js"
);

function createRepository(storage) {
  const context = {
    chrome: {
      storage: {
        local: {
          async get(keys) {
            return { [keys[0]]: storage[keys[0]] };
          },
          async set(values) {
            Object.assign(storage, values);
          }
        }
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(repositoryPath, "utf8"), context);
  return context.DRE.ActionSetRepository;
}

test("pin and unpin persist the isPinned boolean without changing isFavorite", async () => {
  const storage = {
    "MAIN-PAGE-ACCOUNT": [{ id: "set-1", isPinned: false, isFavorite: true }]
  };
  const repository = createRepository(storage);

  await repository.pin("set-1");
  assert.equal(storage["MAIN-PAGE-ACCOUNT"][0].isPinned, true);
  assert.equal(storage["MAIN-PAGE-ACCOUNT"][0].isFavorite, true);

  await repository.unpin("set-1");
  assert.equal(storage["MAIN-PAGE-ACCOUNT"][0].isPinned, false);
  assert.equal(storage["MAIN-PAGE-ACCOUNT"][0].isFavorite, true);
});
