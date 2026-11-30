// // Incolla qui la configurazione della tua app web Firebase
// // (Console Firebase → Impostazioni progetto → Le tue app → SDK setup and configuration → Config).
// // Questi valori non sono segreti: la sicurezza la fanno le regole di Firestore (firestore.rules).
// export const firebaseConfig = {
//   apiKey: "INCOLLA_QUI",
//   authDomain: "INCOLLA_QUI",
//   projectId: "INCOLLA_QUI",
//   storageBucket: "INCOLLA_QUI",
//   messagingSenderId: "INCOLLA_QUI",
//   appId: "INCOLLA_QUI"
// };
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDqI99GAWkXX8TYghvupzrw4AYZ7p6Bw4s",
  authDomain: "casa-wip.firebaseapp.com",
  projectId: "casa-wip",
  storageBucket: "casa-wip.firebasestorage.app",
  messagingSenderId: "668216481786",
  appId: "1:668216481786:web:dc3affcdfd5b85c822b643"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);