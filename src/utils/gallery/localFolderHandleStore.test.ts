import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canUseDirectoryPicker,
  isAbortError,
  queryHandleReadPermission,
  readDirectoryHandleEntries,
  requestHandleReadPermission,
  resolveReloadRecoveryPlan,
  shouldFallbackFromPickerError,
  type MinimalDirectoryHandle,
  type MinimalFileHandle,
} from './localFolderHandleStore';

function makeFileHandle(name: string, content = 'x', type = 'image/jpeg'): MinimalFileHandle {
  return {
    kind: 'file',
    name,
    getFile: async () => new File([content], name, { type }),
  };
}

function makeDirHandle(
  name: string,
  children: Array<MinimalFileHandle | MinimalDirectoryHandle>,
  mode: 'values' | 'entries' = 'values'
): MinimalDirectoryHandle {
  const handle: MinimalDirectoryHandle = { kind: 'directory', name };
  if (mode === 'values') {
    handle.values = async function* () {
      for (const child of children) yield child;
    };
  } else {
    handle.entries = async function* () {
      for (const child of children) yield [child.name, child];
    };
  }
  return handle;
}

describe('localFolderHandleStore pure helpers', () => {
  it('canUseDirectoryPicker requires top-level context and function', () => {
    const topRef = {};
    assert.equal(canUseDirectoryPicker({ showDirectoryPicker: () => {}, self: topRef, top: topRef }), true);
    assert.equal(canUseDirectoryPicker({ showDirectoryPicker: () => {}, self: {}, top: topRef }), false);
    assert.equal(canUseDirectoryPicker({ showDirectoryPicker: undefined, self: topRef, top: topRef }), false);
  });

  it('distinguishes AbortError from fallback-worthy picker errors', () => {
    assert.equal(isAbortError({ name: 'AbortError' }), true);
    assert.equal(shouldFallbackFromPickerError({ name: 'AbortError' }), false);
    assert.equal(shouldFallbackFromPickerError({ name: 'SecurityError' }), true);
    assert.equal(shouldFallbackFromPickerError({ name: 'NotAllowedError' }), true);
    assert.equal(shouldFallbackFromPickerError({ name: 'NotSupportedError' }), true);
  });

  it('readDirectoryHandleEntries recursively reads nested files using values() and entries()', async () => {
    const nested = makeDirHandle('Sub', [makeFileHandle('b.jpg'), makeFileHandle('c.png')], 'entries');
    const broken: MinimalFileHandle = {
      kind: 'file',
      name: 'locked.jpg',
      getFile: async () => {
        throw new Error('Permission denied');
      },
    };
    const root = makeDirHandle('Photos', [makeFileHandle('a.jpg'), broken, nested], 'values');

    const files = await readDirectoryHandleEntries(root);
    assert.deepEqual(
      files.map((f) => f.relativePath),
      ['Photos/a.jpg', 'Photos/Sub/b.jpg', 'Photos/Sub/c.png']
    );
  });

  it('readDirectoryHandleEntries respects shouldAbort', async () => {
    let seen = 0;
    const root = makeDirHandle('Photos', [
      makeFileHandle('1.jpg'),
      makeFileHandle('2.jpg'),
      makeFileHandle('3.jpg'),
    ]);
    const files = await readDirectoryHandleEntries(root, {
      shouldAbort: () => seen++ >= 1,
    });
    assert.equal(files.length, 0);
  });

  it('query/request permission helpers handle missing and rejecting methods', async () => {
    const plain = makeDirHandle('Plain', []);
    assert.equal(await queryHandleReadPermission(plain), 'granted');
    assert.equal(await requestHandleReadPermission(plain), 'granted');

    const promptHandle: MinimalDirectoryHandle = {
      ...plain,
      queryPermission: async () => 'prompt',
      requestPermission: async () => 'granted',
    };
    assert.equal(await queryHandleReadPermission(promptHandle), 'prompt');
    assert.equal(await requestHandleReadPermission(promptHandle), 'granted');
  });

  it('resolveReloadRecoveryPlan picks the right recovery strategy', () => {
    assert.deepEqual(
      resolveReloadRecoveryPlan({
        hasSavedHandle: true,
        handleName: 'Shoots',
        permissionState: 'granted',
      }),
      { kind: 'auto-read' }
    );
    assert.deepEqual(
      resolveReloadRecoveryPlan({
        hasSavedHandle: true,
        handleName: 'Shoots',
        permissionState: 'prompt',
      }),
      { kind: 'prompt-handle', folderName: 'Shoots' }
    );
    assert.deepEqual(
      resolveReloadRecoveryPlan({
        hasSavedHandle: false,
        savedViewFolderName: 'BigFolder',
      }),
      { kind: 'repick', folderName: 'BigFolder' }
    );
    assert.deepEqual(
      resolveReloadRecoveryPlan({
        hasSavedHandle: false,
        savedViewFolderName: 'Curated_Atelier',
      }),
      { kind: 'none' }
    );
    assert.deepEqual(
      resolveReloadRecoveryPlan({
        hasSavedHandle: true,
        handleName: 'Shoots',
        permissionState: 'granted',
        isSampleFolder: true,
      }),
      { kind: 'none' }
    );
  });
});
