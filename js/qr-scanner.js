import { toast } from "./utils.js";

const params=new URLSearchParams(location.search);
if(!params.has("sessionId") && window.Html5Qrcode){
  const scannerElement=document.getElementById("qrScanner");
  const message=document.getElementById("checkinMessage");
  const scanner=new Html5Qrcode("qrScanner");
  const start=async()=>{
    try{
      await scanner.start(
        {facingMode:"environment"},
        {fps:10,qrbox:{width:250,height:250}},
        (decodedText)=>{
          try{
            const url=new URL(decodedText,location.origin);
            if(url.pathname.endsWith("/checkin.html") && url.searchParams.get("sessionId") && url.searchParams.get("token")){
              scanner.stop().then(()=>location.assign(url.href)).catch(()=>location.assign(url.href));
            }else{
              message.textContent="The scanned QR code is not a BVC lab attendance code.";
            }
          }catch{
            message.textContent="The scanned QR code is invalid.";
          }
        }
      );
    }catch(error){
      message.textContent="Camera access could not start. Use the QR link or allow camera permission.";
    }
  };
  start();
}
