import {firebaseConfig,SDK_VERSION} from "./config.js";
async function startAuth(){

const {initializeApp,getApps} = await import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app.js`);
const {setPersistence,browserLocalPersistence,inMemoryPersistence,getAuth,GoogleAuthProvider,signInWithPopup,signInWithRedirect,getRedirectResult,signInAnonymously,createUserWithEmailAndPassword,signInWithEmailAndPassword,sendPasswordResetEmail,sendSignInLinkToEmail,isSignInWithEmailLink,signInWithEmailLink,sendEmailVerification,onAuthStateChanged,signOut,linkWithPopup,linkWithRedirect,linkWithCredential,EmailAuthProvider} = await import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-auth.js`);
const app=getApps().find(a=>a.name==='[DEFAULT]')||initializeApp(firebaseConfig),auth=getAuth(app),provider=new GoogleAuthProvider();
try{await setPersistence(auth,browserLocalPersistence)}catch(e){console.warn('Firebase persistence fallback',e.code||'unknown');await setPersistence(auth,inMemoryPersistence)}
const el=id=>document.getElementById(id),status=(message,error=false)=>{el('authStatus').textContent=message;el('authStatus').classList.toggle('error',error);const gateStatus=el('authGateStatus');if(gateStatus&&el('authGate')&&!el('authGate').hidden)gateStatus.textContent=message};
const readable=e=>({'auth/invalid-email':'El correo electrónico no es válido.','auth/invalid-credential':'Correo o contraseña incorrectos.','auth/email-already-in-use':'Este correo ya tiene una cuenta. Prueba iniciar sesión.','auth/weak-password':'La contraseña es demasiado corta.','auth/popup-blocked':'El navegador bloqueó la ventana. Permite ventanas emergentes o prueba otro navegador.','auth/popup-closed-by-user':'Cerraste la ventana antes de terminar.','auth/unauthorized-domain':'El dominio de la aplicación no está autorizado en Firebase Authentication. Revisa Dominios autorizados.','auth/invalid-api-key':'La API key pública de Firebase no es válida o no pertenece a este proyecto.','auth/app-not-authorized':'La aplicación web no está autorizada para este proyecto Firebase.','auth/operation-not-allowed':'Este método no está habilitado en Firebase.','auth/network-request-failed':'No se pudo conectar. Revisa tu conexión.','auth/too-many-requests':'Demasiados intentos. Espera un momento.','auth/account-exists-with-different-credential':'Ya existe una cuenta con este correo y otro método de acceso.','auth/credential-already-in-use':'Esta cuenta de Google ya está vinculada a otro usuario.','auth/cancelled-popup-request':'Se canceló una ventana de acceso anterior.'}[e.code]||('No se pudo completar la operación: '+(e.code||'error desconocido')));
const run=async(fn)=>{status('Procesando…');try{await fn()}catch(e){status(readable(e),true);console.warn('Firebase Auth',e.code||'auth/unknown')}finally{el('authPassword').value='';el('authRegPassword').value=''}};
document.querySelectorAll('[data-auth-tab]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.auth-pane').forEach(x=>x.classList.remove('active'));el('auth-'+b.dataset.authTab).classList.add('active');document.querySelectorAll('[data-auth-tab]').forEach(x=>x.classList.toggle('gold',x===b))}));
el('authLogin').onclick=()=>run(async()=>{await signInWithEmailAndPassword(auth,el('authEmail').value.trim(),el('authPassword').value);status('Sesión iniciada.')});
el('authRegister').onclick=()=>run(async()=>{const email=el('authRegEmail').value.trim(),pass=el('authRegPassword').value;if(pass.length<6)throw {code:'auth/weak-password'};if(auth.currentUser?.isAnonymous){await linkWithCredential(auth.currentUser,EmailAuthProvider.credential(email,pass))}else{await createUserWithEmailAndPassword(auth,email,pass)}await sendEmailVerification(auth.currentUser);status('Cuenta creada. Revisa tu correo para verificar la dirección.')});
el('authReset').onclick=()=>run(async()=>{const email=el('authEmail').value.trim();if(!email)throw {code:'auth/invalid-email'};await sendPasswordResetEmail(auth,email);status('Si el correo corresponde a una cuenta, revisa tu bandeja de entrada.')});
el('authSendLink').onclick=()=>run(async()=>{const email=el('authLinkEmail').value.trim();if(!email)throw {code:'auth/invalid-email'};await sendSignInLinkToEmail(auth,email,{url:location.origin+location.pathname,handleCodeInApp:true});localStorage.setItem('nexaone-auth-link-email',email);status('Enlace enviado. Revisa tu correo y abre el enlace en el navegador.')});
el('authGoogleGate')?.addEventListener('click',()=>el('authGoogle').click());
el('authGuestGate')?.addEventListener('click',()=>el('authGuest').click());
el('authGoogle').onclick=()=>run(async()=>{
  const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if(mobile){
    if(auth.currentUser?.isAnonymous) await linkWithRedirect(auth.currentUser,provider);
    else await signInWithRedirect(auth,provider);
    return;
  }
  try{
    if(auth.currentUser?.isAnonymous) await linkWithPopup(auth.currentUser,provider);
    else await signInWithPopup(auth,provider);
    status('Sesión con Google iniciada.');
  }catch(e){
    if(['auth/popup-blocked','auth/operation-not-supported-in-this-environment'].includes(e.code)){
      if(auth.currentUser?.isAnonymous) await linkWithRedirect(auth.currentUser,provider);
      else await signInWithRedirect(auth,provider);
      return;
    }
    throw e;
  }
});
el('authGuest').onclick=()=>run(async()=>{try{sessionStorage.setItem('nexaone-guest-approved','1')}catch{}await signInAnonymously(auth);status('Entraste como invitado. Puedes probar las herramientas.')});
el('authLogout').onclick=()=>run(async()=>{await signOut(auth);status('Sesión cerrada.')});
el('authVerify').onclick=()=>run(async()=>{if(!auth.currentUser?.email)throw Error('No hay correo para verificar.');await sendEmailVerification(auth.currentUser);status('Te enviamos un correo de verificación.')});
function emitAuth(user){
const google=(user?.providerData||[]).some(p=>p.providerId==='google.com');
const detail=user?{uid:user.uid,email:user.email||'',displayName:user.displayName||'',emailVerified:!!user.emailVerified,google,getToken:()=>user.getIdToken()}:null;
window.nexaOneAuth={user,detail,getToken:()=>user?user.getIdToken():Promise.resolve('')};
window.dispatchEvent(new CustomEvent('nexaone:auth',{detail}));
}
onAuthStateChanged(auth,user=>{const gate=el('authGate');let guestApproved=false;try{guestApproved=sessionStorage.getItem('nexaone-guest-approved')==='1'}catch{}const accessAllowed=!!user&&(!user.isAnonymous||guestApproved);if(gate)gate.hidden=accessAllowed;document.body.classList.toggle('auth-required',!accessAllowed);el('authSignedOut').hidden=!!user&&!user.isAnonymous;el('authSignedIn').hidden=!user;if(user){el('authUser').textContent=user.isAnonymous?'Invitado':(user.displayName||user.email||'Usuario');const google=(user.providerData||[]).some(p=>p.providerId==='google.com');el('authAccountType').textContent=user.isAnonymous?'Cuenta de invitado: vincúlala a Google o crea una cuenta con correo para conservar el acceso.':('Acceso: '+(google?'Google · ':'correo · ')+'correo verificado: '+(user.emailVerified?'sí':'pendiente'));el('authVerify').hidden=user.isAnonymous||user.emailVerified;status(user.isAnonymous?'Sesión de invitado. Puedes vincularla usando Crear cuenta o Google.':'Sesión activa con Firebase.')}else{status('Firebase listo. Elige cómo deseas entrar.');if(el('authGateStatus'))el('authGateStatus').textContent='Inicia sesión con Google o continúa como invitado.'}emitAuth(user)},error=>{status(readable(error),true);console.warn('Firebase auth state',error.code||'auth/unknown')});
(async()=>{try{await getRedirectResult(auth);if(isSignInWithEmailLink(auth,location.href)){let email=localStorage.getItem('nexaone-auth-link-email');if(!email)email=prompt('Confirma el correo al que enviamos el enlace:');if(email){await signInWithEmailLink(auth,email,location.href);localStorage.removeItem('nexaone-auth-link-email');history.replaceState({},document.title,location.pathname);status('Acceso por correo completado.')}}}catch(e){status(readable(e),true)}})();

}
window.nexaOneAuth={user:null,detail:null,getToken:()=>Promise.resolve('')};
startAuth().catch(()=>{document.getElementById("authStatus").textContent="El acceso en línea no está disponible. Puedes seguir usando las herramientas locales.";document.getElementById("authStatus").classList.add("error");document.querySelectorAll("#firebaseAuthBox button").forEach(b=>b.disabled=true);});
