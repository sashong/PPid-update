const admin = require("firebase-admin");
const prompt = require("prompt-sync")({ sigint: true });

// Initialize with service account
const serviceAccount = require("./serviceAccountKey.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

async function run() {
  console.log("\n Fetching queues...\n");

  // Fetch queues
  const queueSnap = await db.collection("queue generation").get();

  if (queueSnap.empty) {
    console.log(" No queues found");
    return;
  }

  const queues = [];
  let index = 0;

  // Fetch token count per queue
  for (const doc of queueSnap.docs) {
    const queueRef = doc.ref;

    const tokenSnap = await db
      .collection("queue_token")
      .where("queueref", "==", queueRef)
      .get();

    const tokenCount = tokenSnap.size;

    queues.push({
      index,
      ref: queueRef,
      name: doc.data().queuename || doc.id,
      tokenCount,
    });

    console.log(
      `[${index}] ${doc.data().queuename || doc.id} (tokens: ${tokenCount})`
    );

    index++;
  }

  // Select queue
  const qIndex = Number(prompt("\nSelect queue index: "));
  const selectedQueue = queues[qIndex];

  if (!selectedQueue) {
    console.log(" Invalid queue selection");
    return;
  }

  console.log(
    `\n Selected queue: ${selectedQueue.name} (tokens: ${selectedQueue.tokenCount})\n`
  );

  //  Fetch tokens for selected queue
  const tokenSnap = await db
    .collection("queue_token")
    .where("queueref", "==", selectedQueue.ref)
    .get();

  if (tokenSnap.empty) {
    console.log(" No tokens found for this queue");
    return;
  }

  console.log(` Processing ${tokenSnap.size} tokens...\n`);

  //  Batch update
  let batch = db.batch();
  let batchCount = 0;
  let totalUpdated = 0;

  for (const tokenDoc of tokenSnap.docs) {
    const tokenData = tokenDoc.data();
    const deliveryRefRaw = tokenData.deliveryRef;

    let deliverableRef = null;

    if (deliveryRefRaw && typeof deliveryRefRaw.get === "function") {
      deliverableRef = deliveryRefRaw;
    } else if (typeof deliveryRefRaw === "string") {
      deliverableRef = db.doc(deliveryRefRaw);
    }

    if (!deliverableRef) continue;

    const deliverableSnap = await deliverableRef.get();
    if (!deliverableSnap.exists) continue;

    const participantProductId =
      deliverableSnap.data().participantproductid;

    if (!participantProductId) continue;

    //  Update only participantproductid
    batch.update(tokenDoc.ref, {
      participantproductid: participantProductId,
    });

    batchCount++;
    totalUpdated++;

    if (batchCount === 500) {
      await batch.commit();
      batch = db.batch();
      batchCount = 0;
      console.log(" Batch of 500 committed");
    }
  }

  if (batchCount > 0) {
    await batch.commit();
    console.log(` Final batch committed (${batchCount})`);
  }

  console.log(`\n Update complete`);
  console.log(`Total tokens updated: ${totalUpdated}`);
}

run().catch(err => {
  console.error("\n Batch update failed:", err);
});
