// All Humaidees — Firebase (Realtime Database + Auth) init, modular SDK v10
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, push, set, update, remove, get, child, onValue, query, orderByChild, equalTo
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = initializeApp(window.FIREBASE_CONFIG);
const db = getDatabase(app);
const auth = getAuth(app);

window.ahFirebase = {
  app, db, auth,
  ref, push, set, update, remove, get, child, onValue, query, orderByChild, equalTo,
  signInWithEmailAndPassword, signOut, onAuthStateChanged,
  // സെക്കന്ററി ആപ്പ് വഴി പുതിയ അഡ്മിൻ അക്കൗണ്ട് ഉണ്ടാക്കാൻ (നിലവിലെ അഡ്മിൻ ലോഗ്ഔട്ട് ആവാതെ)
  createDistrictAdminAuthUser: async (email, password) => {
    const secondaryApp = initializeApp(window.FIREBASE_CONFIG, "secondary-" + Date.now());
    const secondaryAuth = getAuth(secondaryApp);
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      const uid = cred.user.uid;
      await signOut(secondaryAuth);
      await deleteApp(secondaryApp);
      return uid;
    } catch (err) {
      try { await deleteApp(secondaryApp); } catch (e) {}
      throw err;
    }
  }
};

window.dispatchEvent(new Event("ah-firebase-ready"));
