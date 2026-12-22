import { PlanSheet } from '../types/takeoff';

/**
 * Generates a crisp architectural CAD floor plan image on an offscreen canvas
 * complete with dimension scale bar (10.00 m), rooms, doors, windows, and fixtures
 * so estimators can immediately test Calibration and CAD tracing takeoff.
 */
export function generateSampleFloorPlanSheet(): PlanSheet {
  const width = 1600;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural drafting border
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, width - 64, height - 64);
  ctx.lineWidth = 1;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  // Title Block (Bottom Right)
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(1140, 920, 418, 158);
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1140, 920, 418, 158);
  ctx.beginPath();
  ctx.moveTo(1140, 975);
  ctx.lineTo(1558, 975);
  ctx.moveTo(1140, 1028);
  ctx.lineTo(1558, 1028);
  ctx.moveTo(1380, 1028);
  ctx.lineTo(1380, 1078);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('MERIDIAN RESIDENCE — SUITE 2B', 1158, 955);
  ctx.font = 'bold 16px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('GROUND FLOOR ARCHITECTURAL PLAN', 1158, 1007);
  ctx.font = 'bold 18px monospace';
  ctx.fillStyle = '#0F172A';
  ctx.fillText('SHEET: A1.01', 1158, 1060);
  ctx.fillText('SCALE: 1:100', 1395, 1060);

  // Scale reference: 1 meter = 72 px (10.00 m = 720 px)
  // Top Dimension Line (for instant Scale Calibration!)
  const planLeft = 180;
  const planTop = 170;
  const planW = 1080; // 15.0 m
  const planH = 684; // 9.5 m

  // Dimension line above building: 10.00 m segment (from x=180 to x=900, 720px)
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(180, 118);
  ctx.lineTo(900, 118);
  // Ticks
  ctx.moveTo(180, 102);
  ctx.lineTo(180, 145);
  ctx.moveTo(900, 102);
  ctx.lineTo(900, 145);
  // Diagonal architectural ticks
  ctx.moveTo(172, 126);
  ctx.lineTo(188, 110);
  ctx.moveTo(892, 126);
  ctx.lineTo(908, 110);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(485, 104, 110, 26);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('10.00 m', 540, 123);

  // Right overall vertical dimension: 9.50 m (684 px)
  ctx.beginPath();
  ctx.moveTo(1320, 170);
  ctx.lineTo(1320, 854);
  ctx.moveTo(1285, 170);
  ctx.lineTo(1335, 170);
  ctx.moveTo(1285, 854);
  ctx.lineTo(1335, 854);
  ctx.stroke();
  ctx.save();
  ctx.translate(1344, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('9.50 m', 0, 0);
  ctx.restore();
  ctx.textAlign = 'left';

  // Helper to draw thick architectural walls
  const drawWall = (x1: number, y1: number, x2: number, y2: number, thickness = 14) => {
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = thickness;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  // Helper to cut opening & draw window
  const drawWindow = (x: number, y: number, len: number, horizontal: boolean) => {
    ctx.fillStyle = '#FFFFFF';
    if (horizontal) {
      ctx.fillRect(x, y - 9, len, 18);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y - 6, len, 12);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    } else {
      ctx.fillRect(x - 9, y, 18, len);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 6, y, 12, len);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + len);
      ctx.stroke();
    }
  };

  // Helper to cut opening & draw door swing
  const drawDoor = (
    hingeX: number,
    hingeY: number,
    radius: number,
    orientation: 'right-down' | 'right-up' | 'down-right' | 'down-left' | 'up-right'
  ) => {
    ctx.fillStyle = '#FFFFFF';
    if (orientation === 'right-down' || orientation === 'right-up') {
      ctx.fillRect(hingeX, hingeY - 9, radius, 18);
    } else {
      ctx.fillRect(hingeX - 9, hingeY, 18, radius);
    }

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (orientation === 'right-down') {
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(hingeX, hingeY + radius);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, radius, 0, Math.PI / 2);
      ctx.stroke();
    } else if (orientation === 'right-up') {
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(hingeX, hingeY - radius);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, radius, -Math.PI / 2, 0);
      ctx.stroke();
    } else if (orientation === 'down-right') {
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(hingeX + radius, hingeY);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, radius, 0, Math.PI / 2);
      ctx.stroke();
    } else if (orientation === 'down-left') {
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(hingeX - radius, hingeY);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, radius, Math.PI / 2, Math.PI);
      ctx.stroke();
    } else if (orientation === 'up-right') {
      ctx.moveTo(hingeX, hingeY + radius);
      ctx.lineTo(hingeX + radius, hingeY + radius);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(hingeX, hingeY + radius, radius, -Math.PI / 2, 0);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };

  // Light room floor shading
  ctx.fillStyle = '#FAFBFC';
  ctx.fillRect(planLeft, planTop, planW, planH);

  // Grid lines inside plan (subtle)
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let gx = planLeft; gx <= planLeft + planW; gx += 72) {
    ctx.beginPath();
    ctx.moveTo(gx, planTop);
    ctx.lineTo(gx, planTop + planH);
    ctx.stroke();
  }
  for (let gy = planTop; gy <= planTop + planH; gy += 72) {
    ctx.beginPath();
    ctx.moveTo(planLeft, gy);
    ctx.lineTo(planLeft + planW, gy);
    ctx.stroke();
  }

  // Exterior Perimeter Walls
  drawWall(planLeft, planTop, planLeft + planW, planTop, 16);
  drawWall(planLeft + planW, planTop, planLeft + planW, planTop + planH, 16);
  drawWall(planLeft + planW, planTop + planH, planLeft, planTop + planH, 16);
  drawWall(planLeft, planTop + planH, planLeft, planTop, 16);

  // Interior Partition Walls
  // Living / Kitchen divider (vertical at x = 620, from y = 170 to 530)
  drawWall(620, 170, 620, 530, 10);
  // Horizontal corridor top wall (y = 530, from x = 180 to 900)
  drawWall(180, 530, 900, 530, 10);
  // Master Bedroom vertical wall (x = 900, from y = 170 to 854)
  drawWall(900, 170, 900, 854, 10);
  // Master Bedroom / Bathroom horizontal divider (y = 530, from x = 900 to 1260)
  drawWall(900, 530, 1260, 530, 10);
  // Bottom horizontal corridor wall (y = 635, from x = 180 to 900)
  drawWall(180, 635, 900, 635, 10);
  // Study / Utility divider (x = 560, from y = 635 to 854)
  drawWall(560, 635, 560, 854, 10);

  // Windows on perimeter walls
  drawWindow(280, 170, 160, true); // Living north window
  drawWindow(710, 170, 130, true); // Kitchen north window
  drawWindow(1010, 170, 150, true); // Master Bedroom north window
  drawWindow(1260, 300, 120, false); // Master Bedroom east window
  drawWindow(1260, 660, 90, false); // Bathroom east window
  drawWindow(290, 854, 140, true); // Office south window
  drawWindow(180, 290, 130, false); // Living west window

  // Doors
  drawDoor(380, 854, 68, 'right-up'); // Main Entry Door? Actually put entry at corridor west!
  // Let's restore south wall under 380 and put entry door on West wall of Corridor (180, 550)
  drawWall(360, 854, 470, 854, 16);
  drawDoor(180, 552, 66, 'down-right'); // Main Entry Door
  drawDoor(470, 530, 62, 'right-up'); // Living Room Door
  drawDoor(720, 530, 62, 'right-up'); // Kitchen Door
  drawDoor(900, 340, 64, 'down-right'); // Master Bedroom Door
  drawDoor(1020, 530, 58, 'right-down'); // Bathroom Door
  drawDoor(340, 635, 62, 'right-down'); // Study / Office Door
  drawDoor(700, 635, 58, 'right-down'); // Utility Door

  // Furniture & Fixtures
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;

  // Kitchen Counter + Sink + Stove
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(630, 180, 262, 56);
  ctx.strokeRect(630, 180, 262, 56);
  // Kitchen Sink
  ctx.strokeRect(725, 190, 52, 36);
  ctx.beginPath();
  ctx.arc(751, 208, 4, 0, Math.PI * 2);
  ctx.stroke();
  // 4-burner Stove
  ctx.strokeRect(810, 188, 56, 40);
  [
    [824, 200],
    [852, 200],
    [824, 218],
    [852, 218],
  ].forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Bathroom Fixtures (Plumbing!)
  // Bathtub
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(1110, 540, 140, 68);
  ctx.strokeRect(1110, 540, 140, 68);
  ctx.strokeRect(1120, 548, 120, 52);
  // Toilet (WC)
  ctx.fillRect(924, 792, 46, 20);
  ctx.strokeRect(924, 792, 46, 20);
  ctx.beginPath();
  ctx.ellipse(947, 770, 16, 22, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Vanity Sink 1 & 2
  ctx.fillRect(1040, 800, 140, 44);
  ctx.strokeRect(1040, 800, 140, 44);
  ctx.beginPath();
  ctx.ellipse(1075, 822, 18, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(1145, 822, 18, 13, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Utility Room Washer/Dryer & Utility Sink
  ctx.strokeRect(815, 780, 65, 60);
  ctx.beginPath();
  ctx.arc(847, 810, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(735, 780, 65, 60);

  // Electrical Symbols (Outlets / Panels)
  const drawOutlet = (x: number, y: number) => {
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 3);
    ctx.lineTo(x + 10, y - 3);
    ctx.moveTo(x - 10, y + 3);
    ctx.lineTo(x + 10, y + 3);
    ctx.stroke();
  };
  drawOutlet(202, 240);
  drawOutlet(202, 460);
  drawOutlet(645, 340);
  drawOutlet(922, 240);
  drawOutlet(1238, 440);
  drawOutlet(202, 740);
  drawOutlet(582, 740);

  // Room Labels (clear architectural typography)
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  const drawRoomLabel = (x: number, y: number, title: string, code: string) => {
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(title, x, y);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#64748B';
    ctx.fillText(code, x, y + 20);
  };

  drawRoomLabel(400, 350, 'LIVING ROOM', 'RM 101');
  drawRoomLabel(760, 360, 'KITCHEN & DINING', 'RM 102');
  drawRoomLabel(1080, 350, 'MASTER BEDROOM', 'RM 103');
  drawRoomLabel(540, 588, 'CORRIDOR', 'RM 104');
  drawRoomLabel(1080, 690, 'BATHROOM', 'RM 105');
  drawRoomLabel(370, 745, 'OFFICE / STUDY', 'RM 106');
  drawRoomLabel(710, 725, 'UTILITY', 'RM 107');

  const imageDataUrl = canvas.toDataURL('image/png');

  // Create thumbnail
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 240;
  thumbCanvas.height = Math.round((240 * height) / width);
  const tctx = thumbCanvas.getContext('2d')!;
  tctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  const thumbnailUrl = thumbCanvas.toDataURL('image/png');

  return {
    id: `sheet-sample-${Date.now()}`,
    fileName: 'Meridian_Suite_2B.pdf',
    pageNumber: 1,
    sheetCode: 'A1.01',
    title: 'Ground Floor Architectural Plan',
    discipline: 'Architectural',
    labelStatus: 'done',
    imageDataUrl,
    thumbnailUrl,
    width,
    height,
    pixelsPerMeter: null,
  };
}
