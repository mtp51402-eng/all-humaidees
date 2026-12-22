// All Humaidees — Firebase (Realtime Database + Auth) init, modular SDK v10
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, push, set, update, remove, get, child, onValue, query, orderByChild, equalTo
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, updatePassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = initializeApp(window.FIREBASE_CONFIG);
const db = getDatabase(app);
const auth = getAuth(app);

// കമ്മിറ്റി/അഡ്മിൻ അക്കൗണ്ടുകൾക്ക് പുറത്തേക്ക് "ഇമെയിൽ" എന്ന ആശയം കാണിക്കേണ്ട ആവശ്യമില്ല —
// എല്ലാവരും കാണുന്നത് "ഫോൺ നമ്പർ + പാസ്‌വേഡ്" മാത്രം. Firebase Auth-ന് അകത്തേക്ക് മാത്രമായി,
// ഫോൺ നമ്പറിൽ നിന്ന് ഒരു സ്വകാര്യ (synthetic) ഇമെയിൽ ഉണ്ടാക്കി ഉപയോഗിക്കുന്നു.
function emailForPhone(phone) { return "u" + String(phone).trim() + "@allhumaidees.internal"; }

window.ahFirebase = {
  app, db, auth,
  ref, push, set, update, remove, get, child, onValue, query, orderByChild, equalTo,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, updatePassword,
  emailForPhone,
  // ഫോൺ നമ്പറും പാസ്‌വേഡും വെച്ച് ലോഗിൻ ചെയ്യാൻ (കമ്മിറ്റി/അഡ്മിൻ അക്കൗണ്ടുകൾക്ക്)
  signInWithPhone: (phone, password) => signInWithEmailAndPassword(auth, emailForPhone(phone), password),
  // സെക്കന്ററി ആപ്പ് വഴി പുതിയ കമ്മിറ്റി/അഡ്മിൻ അക്കൗണ്ട് ഉണ്ടാക്കാൻ (നിലവിലെ ലോഗിൻ ലോഗ്ഔട്ട് ആവാതെ)
  createAuthUserWithPhone: async (phone, password) => {
    const email = emailForPhone(phone);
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
