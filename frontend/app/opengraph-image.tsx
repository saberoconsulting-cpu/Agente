import { ImageResponse } from 'next/og';

export const alt = 'SABERO AI, agente de ventas con IA para WhatsApp';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 80, background: 'linear-gradient(135deg,#071A33,#0B3A8F)', color: 'white' }}>
        <div style={{ fontSize: 34, fontWeight: 700, color: '#5EEAD4', letterSpacing: 4 }}>SABERO AI</div>
        <div style={{ marginTop: 28, fontSize: 76, fontWeight: 800, lineHeight: 1.08 }}>Agente de ventas con IA para WhatsApp</div>
        <div style={{ marginTop: 28, fontSize: 34, color: '#DBEAFE' }}>Atiende 24/7, entiende fotos, agenda y da seguimiento</div>
      </div>
    ),
    size,
  );
}
