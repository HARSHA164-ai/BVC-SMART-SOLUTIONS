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
            const isCheckinPage=url.pathname.endsWith("/checkin.html")||url.pathname==="/checkin";
            const hasToken=url.searchParams.get("token")||new URLSearchParams(url.hash.slice(1)).get("token");
            if(url.origin===location.origin && isCheckinPage && url.searchParams.get("sessionId") && hasToken){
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
