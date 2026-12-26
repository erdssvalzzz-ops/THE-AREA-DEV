import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import { ref, set, update, get, push, remove } from "firebase/database";

const PROJECT_ID = "demo-the-area-dev";
const DATABASE_HOST = "127.0.0.1";
const DATABASE_PORT = 9000;
let testEnv;

const profileFor = (uid, username = `Maker_${uid.slice(0, 5)}`) => ({
  uid,
  username,
  bio: "",
  avatarData: "",
  createdAt: Date.now()
});

async function createProfile(uid, username) {
  const database = testEnv.authenticatedContext(uid).database();
  await assertSucceeds(set(ref(database, `profiles/${uid}`), profileFor(uid, username)));
  return database;
}

async function createProject(database, ownerUid, username, projectId = "project-test-1") {
  const project = {
    ownerUid,
    title: "Test Project",
    username,
    description: "A test project used to verify Realtime Database rules.",
    category: "Web Development",
    fileName: "hello.txt",
    fileSize: 5,
    contentType: "text/plain",
    createdAt: Date.now()
  };
  await assertSucceeds(set(ref(database, `projects/${projectId}`), project));
  return projectId;
}

before(async () => {
  const rules = await readFile(new URL("../database.rules.json", import.meta.url), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      rules,
      host: DATABASE_HOST,
      port: DATABASE_PORT
    }
  });
});

beforeEach(async () => {
  await testEnv.clearDatabase();
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test("unauthenticated users cannot read community data", async () => {
  const database = testEnv.unauthenticatedContext().database();
  await assertFails(get(ref(database, "messages")));
  await assertFails(get(ref(database, "projects")));
});

test("a user can create and update only their own profile", async () => {
  const database = await createProfile("user-a", "MakerAlpha");
  await assertSucceeds(update(ref(database, "profiles/user-a"), {
    username: "MakerAlpha2",
    bio: "Updated bio",
    updatedAt: Date.now()
  }));

  const otherUser = testEnv.authenticatedContext("user-b").database();
  await assertFails(update(ref(otherUser, "profiles/user-a"), {
    username: "HijackedName",
    updatedAt: Date.now()
  }));
});

test("profile username and bio validation rejects invalid values", async () => {
  const database = testEnv.authenticatedContext("user-a").database();
  await assertFails(set(ref(database, "profiles/user-a"), {
    ...profileFor("user-a", "x"),
    username: "x"
  }));
  await assertFails(set(ref(database, "profiles/user-a"), {
    ...profileFor("user-a", "MakerAlpha"),
    bio: "b".repeat(181)
  }));
});

test("authenticated users can post valid messages and read the feed", async () => {
  const database = await createProfile("user-a", "MakerAlpha");
  const messageRef = push(ref(database, "messages"));
  await assertSucceeds(set(messageRef, {
    uid: "user-a",
    username: "MakerAlpha",
    text: "Hello from the rules test",
    createdAt: Date.now(),
    replyTo: {
      id: "message-parent",
      uid: "user-b",
      username: "MakerBeta",
      text: "Original message"
    }
  }));
  await assertSucceeds(get(ref(database, "messages")));
});

test("users cannot impersonate another account or post empty messages", async () => {
  const database = await createProfile("user-a", "MakerAlpha");
  await assertFails(set(push(ref(database, "messages")), {
    uid: "user-b",
    username: "MakerBeta",
    text: "Impersonation attempt",
    createdAt: Date.now()
  }));
  await assertFails(set(push(ref(database, "messages")), {
    uid: "user-a",
    username: "MakerAlpha",
    text: "",
    createdAt: Date.now()
  }));
});

test("project owner can upload metadata and its paired file", async () => {
  const database = await createProfile("user-a", "MakerAlpha");
  const projectId = await createProject(database, "user-a", "MakerAlpha");

  await assertSucceeds(set(ref(database, `projectFiles/${projectId}`), {
    ownerUid: "user-a",
    fileData: "data:text/plain;base64,aGVsbG8=",
    createdAt: Date.now()
  }));

  const otherUser = testEnv.authenticatedContext("user-b").database();
  await assertSucceeds(get(ref(otherUser, `projects/${projectId}`)));
  await assertSucceeds(get(ref(otherUser, `projectFiles/${projectId}`)));
});

test("another user cannot upload a file into someone else's project", async () => {
  const ownerDb = await createProfile("user-a", "MakerAlpha");
  const projectId = await createProject(ownerDb, "user-a", "MakerAlpha");
  const attackerDb = testEnv.authenticatedContext("user-b").database();

  await assertFails(set(ref(attackerDb, `projectFiles/${projectId}`), {
    ownerUid: "user-b",
    fileData: "data:text/plain;base64,YXR0YWNr",
    createdAt: Date.now()
  }));
});

test("only the project owner can delete project metadata and file", async () => {
  const ownerDb = await createProfile("user-a", "MakerAlpha");
  const projectId = await createProject(ownerDb, "user-a", "MakerAlpha");
  await assertSucceeds(set(ref(ownerDb, `projectFiles/${projectId}`), {
    ownerUid: "user-a",
    fileData: "data:text/plain;base64,aGVsbG8=",
    createdAt: Date.now()
  }));

  const otherUser = testEnv.authenticatedContext("user-b").database();
  await assertFails(remove(ref(otherUser, `projects/${projectId}`)));
  await assertFails(remove(ref(otherUser, `projectFiles/${projectId}`)));

  await assertSucceeds(remove(ref(ownerDb, `projects/${projectId}`)));
  await assertSucceeds(remove(ref(ownerDb, `projectFiles/${projectId}`)));
});
