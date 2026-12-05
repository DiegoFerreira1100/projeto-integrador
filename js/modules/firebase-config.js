// ============================================
// FIREBASE-CONFIG.JS
// A apiKey do Firebase para web NÃO é um segredo (ela só identifica o projeto).
// Quem protege os dados são as regras do Firestore (firestore.rules).
// ============================================

const firebaseConfig = {
  apiKey: "AIzaSyDT1I4M-p7StR5SghbemE1jNZQpy7oZqek",
  authDomain: "portal-c1e64.firebaseapp.com",
  projectId: "portal-c1e64",
  storageBucket: "portal-c1e64.firebasestorage.app",
  messagingSenderId: "946195631452",
  appId: "1:946195631452:web:2a15587cb1282301164599"
};

firebase.initializeApp(firebaseConfig);

// Disponibiliza globalmente para os módulos
window.auth = firebase.auth();
window.db = firebase.firestore();
