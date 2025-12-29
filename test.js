const admin = require("firebase-admin");
const prompt = require("prompt-sync")({ sigint: true });

admin.initializeApp({
  projectId: "starlabs-test"
});

const db = admin.firestore();

async function run() {
  console.log("\nFetching queues...\n");

    const queueSnap = await db.collection("queue generation").get();

    const queues = [];

    let index = 0;
    for (const doc of queueSnap.docs) {
    const queueRef = doc.ref;

    const tokenSnap = await db
        .collection("queue_token")
        .where("queueref", "==", queueRef)
        .get();

    const tokenCount = tokenSnap.size;

    queues.push({
        index,
        id: doc.id,
        ref: queueRef,
        name: doc.data().queuename || doc.id,
        tokenCount
    });

    console.log(
        `[${index}] ${doc.data().queuename || doc.id} (tokens: ${tokenCount})`
    );

    index++;
    }


  const qIndex = Number(prompt("\nSelect queue index: "));
  const selectedQueue = queues[qIndex];

  if (!selectedQueue) {
    console.log("Invalid queue selection");
    return;
  }

  console.log(`\nSelected Queue: ${selectedQueue.name}\n`);

  const tokenSnap = await db
    .collection("queue_token")
    .where("queueref", "==", selectedQueue.ref)
    .get();

  if (tokenSnap.empty) {
    console.log("No tokens found");
    return;
  }

  console.log("TOKEN ID".padEnd(28), "PARTICIPANT PRODUCT ID");
  console.log("─".repeat(70));

  for (const tokenDoc of tokenSnap.docs) {
    const token = tokenDoc.data();
    const deliveryRefRaw = token.deliveryRef;

    if (!deliveryRefRaw) {
      console.log(tokenDoc.id.padEnd(28), "No deliveryRef");
      continue;
    }

    let deliverableRef;

    // CASE 1: Already a DocumentReference
    if (typeof deliveryRefRaw.get === "function") {
      deliverableRef = deliveryRefRaw;
    }
    // CASE 2: String path like "deliverables/xxxx"
    else if (typeof deliveryRefRaw === "string") {
      deliverableRef = db.doc(deliveryRefRaw);
    }
    //Invalid 
    else {
      console.log(tokenDoc.id.padEnd(28), "Invalid deliveryRef type");
      continue;
    }

    const deliverableSnap = await deliverableRef.get();

    if (!deliverableSnap.exists) {
      console.log(tokenDoc.id.padEnd(28), "Deliverable missing");
      continue;
    }

    const participantProductId =
      deliverableSnap.data().participantproductid || "Not found";

    console.log(tokenDoc.id.padEnd(28), participantProductId);
  }

  console.log("\nScript completed successfully");
}

run().catch(err => {
  console.error("\nScript failed:", err);
});
