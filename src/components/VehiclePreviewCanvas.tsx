/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useEffect, useRef } from 'react';
import { CarType, FrontAttachmentId, RearAttachmentId, RoofLightbarId, Vehicle, VehicleLiveryId } from '../types';
import { CAR_CONFIGS, createDefaultVehicleDamage, isRoadMachinery } from '../vehicleHelpers';
import { 
  getVehicleBasePolygon, 
  getVehicleCabinDimensions, 
  renderVehicleGreenhouseAndBodyPanels, 
  renderVehicleNativeHoodLayer,
  renderSpecializedVehicleAttachments, 
  renderConfigurableTruckWheels,
  renderTruckBareFrame,
  renderTruckFifthWheelCoupling,
  VehicleRenderContext 
} from '../vehicleVisuals';
import { resolveVehicleTruckFrameAndBody } from '../truckChassisVariants';
import { traceSoftbodyPath, renderSoftbodyStressLines } from '../softbodyVisuals';
import { renderUnderHoodEngineBay } from '../engineBayVisuals';
import {
  isRedrawnPassengerCar,
  renderPassengerCarChassisLayer,
  renderPassengerCarUpperLayer,
  renderPassengerCarWheel
} from '../passengerCarModels';
import { isBespokeModel, renderBespokeModelWheels } from '../bespokeModels';
import {
  isRedrawnVanBus,
  renderVanBusWheels,
  renderVanBusChassisLayer,
  renderVanBusUpperLayer
} from '../vanBusModels';
import {
  isRedrawnMotorcycle,
  renderMotorcycleChassisLayer,
  renderMotorcycleUpperLayer
} from '../motorcycleModels';
import {
  isRedrawnHeavyEquipment,
  renderHeavyEquipmentWheels,
  renderHeavyEquipmentChassisLayer,
  renderHeavyEquipmentUpperLayer
} from '../heavyEquipmentModels';
import {
  isRedrawnGazelle,
  renderGazelleWheels,
  renderGazelleChassisLayer,
  renderGazelleUpperLayer
} from '../gazelleModels';
import {
  isNewFictionalVehicle,
  hasNewVehicleEngineBay,
  renderNewVehicleWheels,
  renderNewVehicleChassis,
  renderNewVehicleUpper,
} from '../newVehicles';
import {
  renderVehicleLiveryOverlay,
  renderVehicleRoofLightbar
} from '../vehicleAppearanceModifiers';

export interface VehiclePreviewCanvasProps {
  carType: CarType | string;
  color: string;
  roofColor?: string;
  frameId?: string;
  bodyId?: string;
  roofLightbarId?: RoofLightbarId;
  liveryId?: VehicleLiveryId;
  frontAttachmentId?: FrontAttachmentId;
  rearAttachmentId?: RearAttachmentId;
  engineId?: string;
  turboKitId?: string;
  hoodOpen?: boolean;
  width?: number;
  height?: number;
  className?: string;
  fill?: boolean;
  showPedestal?: boolean;
  angle?: number;
}

export const VehiclePreviewCanvas: React.FC<VehiclePreviewCanvasProps> = ({
  carType,
  color,
  roofColor,
  frameId,
  bodyId,
  roofLightbarId,
  liveryId,
  frontAttachmentId,
  rearAttachmentId,
  engineId,
  turboKitId,
  hoodOpen,
  width = 220,
  height = 140,
  className = '',
  fill = false,
  showPedestal = true,
  angle = 0
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();

    const config = CAR_CONFIGS[carType] || CAR_CONFIGS.sedan || {
      width: 20,
      length: 42,
      wheelBase: 26,
      mass: 1400
    };

    const resolvedTruck = resolveVehicleTruckFrameAndBody({
      type: carType,
      frameId,
      bodyId
    });

    const effLength = resolvedTruck ? resolvedTruck.frame.lengthPx : config.length;
    const effWidth = config.width;
    const halfL = effLength / 2;
    const halfW = effWidth / 2;

    // Use a reference minimum bounding size (44x20 = standard sedan) so small vehicles
    // (mopeds, motorcycles, microcars) look proportionally smaller than sedans, SUVs, and trucks
    const isExcavator = carType === 'excavator_ek12';
    const hasBlade = frontAttachmentId === 'blade_dozer';
    const hasBrush = rearAttachmentId === 'brush_sweeper';
    const extraLen = (hasBlade ? 9 : 0) + (hasBrush ? 8 : 0);
    const refLength = Math.max(isExcavator ? effLength * 1.65 : effLength + extraLen, 44);
    const refWidth = Math.max(effWidth, 20);
    const scaleX = (canvas.width * 0.78) / (refLength + 10);
    // without the pedestal and with `fill` the car may take the whole height
    const scaleY = (canvas.height * (fill ? 0.82 : 0.74)) / (fill ? refWidth + 8 : refWidth * 2 + 10);
    const scale = Math.min(scaleX, scaleY, fill ? 5 : 2.9);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    if (angle !== 0) {
      ctx.rotate(angle);
    }
    ctx.scale(scale, scale);
    if (isExcavator) {
      ctx.translate(-10, 0);
    } else if (hasBrush && !hasBlade) {
      ctx.translate(3, 0);
    } else if (hasBlade && !hasBrush) {
      ctx.translate(-2.5, 0);
    }

    // Showroom rotating pedestal platform
    if (showPedestal) {
      const pedRx = Math.max(halfL, 21) * 1.42;
      const pedRy = Math.max(halfW, 9.5) * 2.8;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(0, 0, pedRx, pedRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#c68a35';
      ctx.lineWidth = 1.6 / scale;
      ctx.beginPath();
      ctx.ellipse(0, 0, pedRx * 0.97, pedRy * 0.96, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const dummyCar = {
      id: 'preview',
      type: carType,
      frameId,
      bodyId,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      steerAngle: 0,
      targetSteerAngle: 0,
      speed: 0,
      lateralVelocity: 0,
      angularVelocity: 0,
      mass: resolvedTruck ? resolvedTruck.frame.massKg + resolvedTruck.body.massKg : config.mass,
      length: effLength,
      width: effWidth,
      wheelBase: resolvedTruck ? resolvedTruck.frame.wheelBasePx : config.wheelBase,
      hitchOffset: resolvedTruck && resolvedTruck.body.id === 'body_fifth_wheel' ? resolvedTruck.frame.fifthWheelOffsetPx : (config as { hitchOffset?: number }).hitchOffset,
      color: color || '#38bdf8',
      roofColor: roofColor || color || '#38bdf8',
      roofLightbarId: roofLightbarId || 'none',
      liveryId: liveryId || 'none',
      frontAttachmentId: frontAttachmentId || 'none',
      rearAttachmentId: rearAttachmentId || 'none',
      tractorBladePos: 0.18,
      tractorBladeAngle: 0,
      tractorBrushPos: 0.14,
      sirenOn: Boolean(roofLightbarId && roofLightbarId !== 'none'),
      sirenStrobe: 0.35,
      headlightsOn: true,
      headlightMode: 'low_beam',
      brakeLightsOn: false,
      isReversing: false,
      turnSignal: 'none',
      turnSignalTimer: 0,
      isLocked: true,
      ownerId: 'player',
      isParked: true,
      engineState: (engineId || turboKitId || hoodOpen) ? {
        engineId,
        turboKitId,
        hoodOpen: !!hoodOpen,
        batteryInstalled: true,
        batteryPosConnected: true,
        batteryNegConnected: true,
        radiatorWater: 100,
        oilLevel: 100,
        temperature: 82,
        engineRunning: false,
        rpm: 0,
      } as any : undefined,
      isPlayerControlled: false,
      targetSpeed: 0,
      currentLaneId: null,
      targetWaypointIndex: 0,
      routeWaypoints: [],
      aiState: 'parked',
      requiredFuel: 'ai95',
      craneOutriggerExt: bodyId === 'body_crane_ks3577' ? 0.45 : 0,
      craneTurretAngle: bodyId === 'body_crane_ks3577' ? 0.14 : 0,
      craneBoomExtension: bodyId === 'body_crane_ks3577' ? 0.25 : 0,
      damage: createDefaultVehicleDamage(effLength, effWidth)
    } as unknown as Vehicle;

    // Drop Shadow under vehicle
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 0, halfL * 1.05, halfW * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();

    if ((config as any).isTrackedTank) {
      const base = color || '#4b5838';
      // Tracks
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-halfL * 0.92, -halfW * 0.96, halfL * 1.84, halfW * 0.42);
      ctx.fillRect(-halfL * 0.92, halfW * 0.54, halfL * 1.84, halfW * 0.42);
      // Hull
      ctx.fillStyle = base;
      ctx.fillRect(-halfL * 0.96, -halfW * 0.74, halfL * 1.92, halfW * 1.48);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4 / scale;
      ctx.strokeRect(-halfL * 0.96, -halfW * 0.74, halfL * 1.92, halfW * 1.48);
      // Rear MTO grille
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      ctx.fillRect(-halfL * 0.85, -halfW * 0.58, halfL * 0.48, halfW * 1.16);
      // Turret
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.arc(3, 0, halfW * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 125mm gun barrel
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(5, -1.8, halfL * 1.15, 3.6);
      ctx.fillStyle = base;
      ctx.fillRect(19, -2.4, 8, 4.8);
      ctx.restore();
      return;
    }

    const isMachinery = isRoadMachinery(dummyCar.type);
    const isHeavyTruck = resolvedTruck || dummyCar.type === 'bus' || dummyCar.type === 'delivery_truck' || dummyCar.type === 'pickup_heavy';
    const isSport = dummyCar.type === 'sports' || dummyCar.type === 'supercar' || dummyCar.type === 'coupe_gt' || dummyCar.type === 'hatch_hot' || dummyCar.type === 'muscle' || dummyCar.type === 'muscle_classic';
    const isMicro = dummyCar.type === 'micro_car' || dummyCar.type === 'compact_matiz' || dummyCar.type === 'retro_bubble' || dummyCar.type === 'liftback_tavria';
    const isOffroadOrVan = dummyCar.type === 'offroad_hardcore' || dummyCar.type === 'suv_classic_box' || dummyCar.type === 'suv' || dummyCar.type === 'suv_luxury' ||
                           dummyCar.type === 'crossover_compact' || dummyCar.type === 'pickup' || dummyCar.type === 'van' || dummyCar.type === 'van_camper' ||
                           dummyCar.type === 'van_cargo_old' || dummyCar.type === 'bus_minibus';

    const wheelL = isHeavyTruck ? 10.0 : (isOffroadOrVan ? 8.6 : (isSport ? 8.0 : (isMicro ? 6.6 : 7.6)));
    const wheelW = isHeavyTruck ? 3.8 : (isOffroadOrVan ? 3.5 : (isSport ? 3.4 : (isMicro ? 2.5 : 3.0)));
    const frontAxleX = dummyCar.type === 'supercar' ? halfL * 0.68 : halfL * 0.65;
    const rearAxleX = -halfL * 0.65;
    const trackY = halfW - 0.6;

    const renderFixedWheel = (wx: number, wy: number, w = wheelW) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(wx - wheelL / 2, wy, wheelL, w);
      ctx.fillStyle = isSport ? '#cbd5e1' : '#64748b';
      ctx.fillRect(wx - wheelL / 2 + 1.5, wy + 0.5, wheelL - 3.0, w - 1.0);
    };

    const cabinDim = getVehicleCabinDimensions(dummyCar, halfL, halfW, 0, 0);
    const deformFunc = (x: number, y: number): [number, number] => [x, y];
    
    const drawDeformedRect = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
      if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return;
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
    };
    
    const drawDeformedLine = (x1: number, y1: number, x2: number, y2: number, stroke: string, lineWidth = 1) => {
      if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    
    const drawDeformedCircle = (cx: number, cy: number, r: number, fill: string, stroke?: string, lineWidth = 1) => {
      if (!isFinite(cx) || !isFinite(cy) || !isFinite(r) || r <= 0) return;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    };

    const vCtx: VehicleRenderContext = {
      ctx,
      car: dummyCar,
      halfL,
      halfW,
      fc: 0,
      rc: 0,
      cabinX: cabinDim.cabinX,
      cabinL: cabinDim.cabinL,
      cabinW: cabinDim.cabinW,
      deform: deformFunc,
      drawDeformedRect,
      drawDeformedLine,
      drawDeformedCircle,
      nightAlpha: 0.1
    };

    const isNewFictional = !resolvedTruck && isNewFictionalVehicle(dummyCar.type);
    const isRedrawnGazelleTruck = isRedrawnGazelle(dummyCar.type);
    const isRedrawnPassenger = !resolvedTruck && isRedrawnPassengerCar(dummyCar.type);
    const isRedrawnVan = !resolvedTruck && isRedrawnVanBus(dummyCar.type);
    const isRedrawnMoto = !resolvedTruck && isRedrawnMotorcycle(dummyCar.type);
    const isRedrawnHeavy = !resolvedTruck && isRedrawnHeavyEquipment(dummyCar.type);
    const isRedrawnCar = isNewFictional || isRedrawnGazelleTruck || isRedrawnPassenger || isRedrawnVan || isRedrawnMoto || isRedrawnHeavy;

    const basePoly = getVehicleBasePolygon(dummyCar, halfL, halfW, 0, 0, 0, 0, 0, 0, 0, 0);
    if (isNewFictional) {
      renderNewVehicleWheels(vCtx);
      renderNewVehicleChassis(vCtx, basePoly);
    } else if (isRedrawnMoto) {
      renderMotorcycleChassisLayer(vCtx);
    } else if (isRedrawnHeavy) {
      renderHeavyEquipmentWheels(vCtx);
      renderHeavyEquipmentChassisLayer(vCtx);
    } else if (!isMachinery) {
      if (isRedrawnGazelleTruck) {
        renderGazelleWheels(vCtx, 0);
      } else if (resolvedTruck) {
        renderConfigurableTruckWheels(vCtx, resolvedTruck);
      } else if (isRedrawnVan) {
        renderVanBusWheels(vCtx, 0);
      } else if (isBespokeModel(dummyCar.type)) {
        renderBespokeModelWheels(vCtx);
      } else if (isRedrawnPassenger) {
        const isOffroadTire =
          dummyCar.type === 'offroad_hardcore' ||
          dummyCar.type === 'suv_classic_box' ||
          dummyCar.type === 'pickup' ||
          dummyCar.type === 'pickup_heavy' ||
          dummyCar.type === 'suv' ||
          dummyCar.type === 'suv_luxury' ||
          dummyCar.type === 'wagon_allroad';
        const tuckedTrackY = halfW - wheelW * 0.55;
        renderPassengerCarWheel(ctx, rearAxleX, -tuckedTrackY, wheelL, wheelW, 0, isOffroadTire);
        renderPassengerCarWheel(ctx, rearAxleX, tuckedTrackY, wheelL, wheelW, 0, isOffroadTire);
        if (dummyCar.type === 'pickup_heavy') {
          renderPassengerCarWheel(ctx, rearAxleX, -(halfW + 1.4 - wheelW * 0.45), wheelL, wheelW * 0.92, 0, true);
          renderPassengerCarWheel(ctx, rearAxleX, halfW + 1.4 - wheelW * 0.45, wheelL, wheelW * 0.92, 0, true);
        }
        renderPassengerCarWheel(ctx, frontAxleX, -tuckedTrackY, wheelL, wheelW, 0, isOffroadTire);
        renderPassengerCarWheel(ctx, frontAxleX, tuckedTrackY, wheelL, wheelW, 0, isOffroadTire);
      } else {
        renderFixedWheel(rearAxleX, -trackY);
        renderFixedWheel(rearAxleX, trackY - wheelW);
        renderFixedWheel(frontAxleX, -trackY);
        renderFixedWheel(frontAxleX, trackY - wheelW);
      }

      // Body Shell
      if (isRedrawnGazelleTruck) {
        renderGazelleChassisLayer(vCtx);
      } else if (resolvedTruck) {
        renderTruckBareFrame(vCtx, resolvedTruck);
        if (resolvedTruck.body.id === 'body_fifth_wheel') {
          renderTruckFifthWheelCoupling(vCtx, resolvedTruck);
        }

        const cabRearX = cabinDim.cabinX - cabinDim.cabinL * 0.5 - 0.4;
        const bId = resolvedTruck.body.id;
        const isFireBody = bId === 'body_fire_pumper' || bId === 'body_fire_ladder' || bId === 'body_fire_rescue';
        const cabShellColor = isFireBody ? '#dc2626' : dummyCar.color;

        ctx.save();
        ctx.beginPath();
        traceSoftbodyPath(ctx, basePoly);
        ctx.closePath();
        ctx.clip();

        ctx.fillStyle = cabShellColor;
        ctx.fillRect(cabRearX, -halfW - 2, (halfL - cabRearX) + 4, halfW * 2 + 4);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(cabRearX, -halfW + 0.4, halfL - cabRearX, halfW * 2 - 0.8);
        ctx.restore();
      } else if (isRedrawnPassenger) {
        renderPassengerCarChassisLayer(vCtx, basePoly);
      } else if (isRedrawnVan) {
        renderVanBusChassisLayer(vCtx);
      } else {
        ctx.fillStyle = dummyCar.color;
        ctx.beginPath();
        traceSoftbodyPath(ctx, basePoly);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        renderSoftbodyStressLines(ctx, basePoly);
      }

      if (!isRedrawnCar) {
        const hasCustomGrille = !!resolvedTruck;
        if (!hasCustomGrille) {
          const grilleW = Math.max(halfW * 1.0, halfW * 2 - 14);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(halfL - 2, -grilleW / 2, 1.5, grilleW);
        }

        // Headlights
        const leftLampX = halfL - 3.2;
        const leftLampY = -halfW + 3.2;
        const rightLampX = halfL - 3.2;
        const rightLampY = halfW - 3.2;

        const drawHeadlight = (lx: number, ly: number) => {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(lx, ly, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.lineWidth = 0.5;
          ctx.stroke();
        };

        drawHeadlight(leftLampX, leftLampY);
        drawHeadlight(rightLampX, rightLampY);

        if (!resolvedTruck) {
          const rearLeftX = -halfL + 2.5;
          const rearLeftY = -halfW + 3.2;
          const rearRightX = -halfL + 2.5;
          const rearRightY = halfW - 3.2;

          const drawTaillight = (rx: number, ry: number) => {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(rx - 1, ry - 1, 2, 2);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
            ctx.lineWidth = 0.5;
            ctx.strokeRect(rx - 1, ry - 1, 2, 2);
          };

          drawTaillight(rearLeftX, rearLeftY);
          drawTaillight(rearRightX, rearRightY);
        }
      }
    }

    (vCtx as unknown as { bareFrameAlreadyDrawn?: boolean; fifthWheelAlreadyDrawn?: boolean }).bareFrameAlreadyDrawn = true;
    (vCtx as unknown as { bareFrameAlreadyDrawn?: boolean; fifthWheelAlreadyDrawn?: boolean }).fifthWheelAlreadyDrawn = true;

    if (isNewFictional) {
      renderNewVehicleUpper(vCtx);
      if (hasNewVehicleEngineBay(dummyCar.type)) {
        renderUnderHoodEngineBay(vCtx);
        renderVehicleNativeHoodLayer(vCtx);
      }
    } else if (isRedrawnMoto) {
      renderMotorcycleUpperLayer(vCtx);
    } else if (isRedrawnHeavy) {
      renderHeavyEquipmentUpperLayer(vCtx);
      if (!isMachinery) {
        renderUnderHoodEngineBay(vCtx);
        renderVehicleNativeHoodLayer(vCtx);
      }
    } else if (!isMachinery) {
      if (isRedrawnGazelleTruck) {
        renderGazelleUpperLayer(vCtx);
      } else if (isRedrawnPassenger) {
        renderPassengerCarUpperLayer(vCtx);
      } else if (isRedrawnVan) {
        renderVanBusUpperLayer(vCtx);
      } else {
        renderVehicleGreenhouseAndBodyPanels(vCtx);
      }
      renderUnderHoodEngineBay(vCtx);
      renderVehicleNativeHoodLayer(vCtx);
    }
    if (!isRedrawnCar) {
      renderSpecializedVehicleAttachments(vCtx);
    }
    if (!(String(dummyCar.type).startsWith('trailer_'))) {
      renderVehicleLiveryOverlay(vCtx);
      if (dummyCar.type !== 'excavator_ek12') {
        renderVehicleRoofLightbar(vCtx);
      }
    }

    ctx.restore();
  }, [carType, color, roofColor, frameId, bodyId, roofLightbarId, liveryId, frontAttachmentId, rearAttachmentId, engineId, turboKitId, hoodOpen, width, height, fill, showPedestal, angle]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
      style={{ display: 'block' }}
    />
  );
};
