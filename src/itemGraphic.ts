/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Procedural 2D Canvas Models for all Items & Trash in the Game
import { drawFoodItem } from './graphics/foodGraphics';
import { drawDrinkItem } from './graphics/drinkGraphics';
import { drawMedicalItem } from './graphics/medicalGraphics';
import { drawGearToolItem } from './graphics/gearToolGraphics';
import { drawLeftoverItem } from './graphics/leftoverGraphics';
import { drawClothingItem } from './graphics/clothingGraphics';
import { drawSmartphoneItem } from './graphics/smartphoneGraphics';
import { drawHardwareComponentItem } from './graphics/hardwareComponentGraphics';
import { drawFurnitureItem } from './graphics/furnitureGraphics';
import { drawKitchenAndValuableItem } from './graphics/kitchenAndValuablesGraphics';
import { drawMeatAndPoultryItem, drawMeatCutForm } from './graphics/meatAndPoultryGraphics';
import { drawFishAndSeafoodItem } from './graphics/fishAndSeafoodGraphics';
import { drawProduceAndMushroomItem } from './graphics/produceAndMushroomGraphics';
import { drawPantryAndDairyItem } from './graphics/pantryAndDairyGraphics';
import { drawPaperPackagingItem } from './graphics/paperPackagingGraphics';
import { drawCandyPackagingItem } from './graphics/candyPackagingGraphics';
import { drawChocolatePackagingItem } from './graphics/chocolatePackagingGraphics';
import { drawCulinaryDishItem } from './graphics/culinaryGraphics';
import { drawDoughItem, drawRollingPinItem } from './graphics/doughGraphics';
import { drawWeaponOrAmmoItem } from './graphics/weaponGraphics';
import { drawShadow, drawItemWithDynamicState, hasActiveItemVisualState } from './graphics/itemGraphicShared';
import { isJarCanOrBottleContainer, resolveContainerVisualAttributes } from './liquidSystem';
import { ITEM_CATALOG, LEGACY_KITCHENWARE_PRESETS, getResolvedFluidContainerConfig, getResolvedPackagingConfig } from './items';
import { LEGACY_PHONE_PRESETS, buildPhoneAttributes } from './phoneData';
import {
  LEGACY_PRODUCE_PRESETS,
  LEGACY_BRANCH_PRESETS,
  buildProduceAttributes,
  buildBranchAttributes,
  resolveProduceModelKey
} from './produceData';

let currentRenderDepth = 0;

/** Material-aware studio render for catalog entries without a dedicated model. */
function drawUncataloguedItem(ctx: CanvasRenderingContext2D, id: string, item?: any) {
  const def = ITEM_CATALOG[id];
  const category = String(def?.category || item?.category || '').toLowerCase();
  const label = String(def?.nameRu || def?.name || id).replace(/[_-]+/g, ' ');
  const seed = Array.from(id).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const hue = seed % 360;
  const color = `hsl(${hue} 32% 44%)`;
  const dark = `hsl(${hue} 36% 24%)`;
  const light = `hsl(${hue} 28% 68%)`;
  const isFood = /food|drink|produce|meat|fish/.test(category);
  const isMedical = /med/.test(category) || /med|bandage|tablet|pill|ointment|spray/i.test(id);
  const isTool = /auto|tool|weapon|ammo/.test(category) || /tool|wrench|part|bolt|screw|filter|fuse/i.test(id);
  const isSoft = /cloth|gear|clothing/.test(category) || /cloth|shirt|sock|glove|bag|sack/i.test(id);
  const isBottle = /bottle|can|jar|fluid|oil|fuel|water|drink|spray/i.test(id) || category === 'drink';
  const r = 5.8;
  drawShadow(ctx, 5.5, 6.6, 6.3, 0.3);
  const body = ctx.createLinearGradient(-7, -7, 7, 7);
  body.addColorStop(0, light);
  body.addColorStop(0.38, color);
  body.addColorStop(1, dark);
  ctx.fillStyle = body;
  ctx.strokeStyle = 'rgba(20,18,15,.72)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  if (isBottle) {
    ctx.moveTo(-4.2, -5); ctx.lineTo(-2.4, -7); ctx.lineTo(-2.1, -9); ctx.lineTo(2.1, -9);
    ctx.lineTo(2.4, -7); ctx.lineTo(4.2, -5); ctx.lineTo(4.5, 5.2); ctx.quadraticCurveTo(0, 7.5, -4.5, 5.2); ctx.closePath();
  } else if (isSoft) {
    ctx.moveTo(-4, -6); ctx.lineTo(-1.4, -7); ctx.lineTo(0, -5.4); ctx.lineTo(1.6, -7); ctx.lineTo(4.5, -5.8); ctx.lineTo(6, -1.5); ctx.lineTo(4.2, 0); ctx.lineTo(3.8, 5.8); ctx.quadraticCurveTo(0, 7, -4, 5.5); ctx.lineTo(-4.2, 0); ctx.lineTo(-6, -1.5); ctx.closePath();
  } else if (isFood) {
    ctx.ellipse(0, 0, 5.3, 5.8, -0.18, 0, Math.PI * 2);
  } else if (isMedical) {
    ctx.roundRect(-4.4, -6.2, 8.8, 12.4, 2.2);
  } else if (isTool) {
    ctx.moveTo(-5.4, -5.2); ctx.lineTo(1.8, -5.2); ctx.lineTo(5.4, -1.7); ctx.lineTo(5.4, 3); ctx.lineTo(1.2, 6); ctx.lineTo(-4.8, 4); ctx.closePath();
  } else {
    ctx.moveTo(-4.4, -6); ctx.lineTo(3.4, -6); ctx.lineTo(5.6, -3.8); ctx.lineTo(5.6, 4.8); ctx.lineTo(3.8, 6); ctx.lineTo(-4.5, 6); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  // Fine material grain, seams, and edge reflections make the silhouette read as a physical object.
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#fff4dc'; ctx.lineWidth = 0.35;
  for (let i = 0; i < 5; i++) {
    const x = -3.5 + ((seed >>> (i * 3)) % 7);
    ctx.beginPath(); ctx.moveTo(x, -4.5); ctx.lineTo(x + (((seed >>> (i + 9)) & 3) - 1), 4.2); ctx.stroke();
  }
  ctx.restore();
  if (isBottle) {
    ctx.fillStyle = '#d7d2c4'; ctx.fillRect(-2.2, -10, 4.4, 1.8);
    ctx.strokeStyle = 'rgba(35,32,28,.65)'; ctx.lineWidth = .35;
    for (let y = -9.7; y < -8.2; y += .55) { ctx.beginPath(); ctx.moveTo(-2.1,y); ctx.lineTo(2.1,y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(245,239,220,.68)'; ctx.fillRect(-3.8, -1.7, 7.6, 3.7);
    ctx.fillStyle = dark; ctx.font = 'bold 2.1px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label.slice(0, 13), 0, .7);
  } else if (isMedical) {
    ctx.fillStyle = 'rgba(247,244,231,.92)'; ctx.fillRect(-3.1, -2, 6.2, 4);
    ctx.fillStyle = '#b52f31'; ctx.fillRect(-.6, -1.4, 1.2, 2.8); ctx.fillRect(-1.4, -.6, 2.8, 1.2);
  } else if (isTool) {
    ctx.strokeStyle = 'rgba(232,238,237,.72)'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(-3.5, 3.7); ctx.lineTo(2.8, -3.8); ctx.stroke();
  } else if (!isFood && !isSoft) {
    ctx.strokeStyle = 'rgba(255,245,224,.65)'; ctx.lineWidth = .45; ctx.beginPath(); ctx.moveTo(-3.4,-4.5); ctx.lineTo(3.2,-4.5); ctx.stroke();
    ctx.fillStyle = 'rgba(244,239,225,.82)'; ctx.fillRect(-3.2, -1.4, 6.4, 3.1);
    ctx.fillStyle = 'rgba(40,35,29,.82)'; ctx.font = 'bold 1.8px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label.slice(0, 12), 0, .6);
  } else if (isFood) {
    ctx.fillStyle = 'rgba(255,239,191,.55)'; ctx.beginPath(); ctx.ellipse(-1.5,-2.5,1.5,.7,-.5,0,Math.PI*2); ctx.fill();
  }
  // Tiny embossed edge gives the generated model a consistent studio-lit finish.
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = .45;
  ctx.beginPath(); ctx.moveTo(-3.8, -5.2); ctx.quadraticCurveTo(0, -6.3, 3.4, -5); ctx.stroke();
}

export function drawItemModel2D(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  centerX: number = 0,
  centerY: number = 0,
  size: number = 24,
  item?: any,
  isInnerContentRender: boolean = false,
  rawCatalogOnly: boolean = false
) {
  if (currentRenderDepth >= 2) return;
  const isInner = isInnerContentRender || currentRenderDepth > 0;
  currentRenderDepth++;

  ctx.save();
  try {
    ctx.translate(centerX, centerY);

    const scale = size / 24;
    ctx.scale(scale, scale);

    // If called with a catalog ID that maps to a unified fluid container or packaged container,
    // synthesize the unified container ID and attributes unless rawCatalogOnly is requested
    let effectiveId = item?.itemId || itemId;
    let effectiveItem = item;
    const legacyKitchenware = LEGACY_KITCHENWARE_PRESETS[effectiveId];
    if (legacyKitchenware) {
      effectiveId = legacyKitchenware.kind;
      effectiveItem = {
        ...effectiveItem,
        itemId: legacyKitchenware.kind,
        kitchenwareAttributes: {
          ...legacyKitchenware,
          ...(effectiveItem?.kitchenwareAttributes || {})
        }
      };
    } else if (LEGACY_PHONE_PRESETS[effectiveId]) {
      const legacyId = effectiveId;
      effectiveId = 'phone';
      effectiveItem = {
        ...effectiveItem,
        itemId: 'phone',
        phoneAttributes: effectiveItem?.phoneAttributes || buildPhoneAttributes(legacyId)
      };
    } else if (
      LEGACY_PRODUCE_PRESETS[effectiveId] &&
      (isInner || rawCatalogOnly || !getResolvedPackagingConfig(effectiveId))
    ) {
      const lp = LEGACY_PRODUCE_PRESETS[effectiveId];
      effectiveId = lp.speciesId;
      effectiveItem = {
        ...effectiveItem,
        itemId: lp.speciesId,
        produceAttributes: effectiveItem?.produceAttributes || buildProduceAttributes(lp.speciesId, lp.overrides)
      };
    } else if (
      LEGACY_BRANCH_PRESETS[effectiveId] &&
      (isInner || rawCatalogOnly || !getResolvedPackagingConfig(effectiveId))
    ) {
      const lbId = effectiveId;
      effectiveId = 'plant_branch';
      effectiveItem = {
        ...effectiveItem,
        itemId: 'plant_branch',
        branchAttributes: effectiveItem?.branchAttributes || buildBranchAttributes(lbId)
      };
    }
    const legacyFluid = !isInner && !rawCatalogOnly ? getResolvedFluidContainerConfig(effectiveId) : null;
    if (legacyFluid) {
      const origId = effectiveItem?.originalCatalogId || effectiveId;
      effectiveId = legacyFluid.containerId;
      if (!effectiveItem || !effectiveItem.fluidStorage) {
        const capMl = legacyFluid.amountMl > 0 ? legacyFluid.amountMl : 500;
        const visuals = isJarCanOrBottleContainer(effectiveId)
          ? resolveContainerVisualAttributes(effectiveId, legacyFluid.liquidId, legacyFluid.attributes, origId, effectiveItem?.containerVisuals)
          : undefined;
        effectiveItem = {
          ...effectiveItem,
          itemId: legacyFluid.containerId,
          originalCatalogId: origId,
          containerVisuals: visuals,
          fluidStorage: {
            containerTypeId: legacyFluid.containerId,
            liquidId: legacyFluid.liquidId,
            currentMl: legacyFluid.amountMl,
            maxMl: capMl,
            capacityMl: capMl,
            containerVisuals: visuals,
            attributes: legacyFluid.attributes
          }
        };
      }
    } else {
      const shouldResolvePkg = !isInner && !rawCatalogOnly && (!effectiveItem || !ITEM_CATALOG[effectiveId]);
      const legacyPkg = shouldResolvePkg ? getResolvedPackagingConfig(effectiveId) : null;
      if (legacyPkg) {
        const origPkgId = effectiveId;
        effectiveId = legacyPkg.containerId;
        if (!effectiveItem || !effectiveItem.contents) {
          const previewCount = Math.min(18, legacyPkg.countInside || 1);
          const previewContents = Array.from({ length: previewCount }, (_, idx) => {
            const preset = legacyPkg.innerGummyPresets && legacyPkg.innerGummyPresets.length > 0
              ? legacyPkg.innerGummyPresets[idx % legacyPkg.innerGummyPresets.length]
              : undefined;
            const pelmenPreset = legacyPkg.innerPelmenPresets && legacyPkg.innerPelmenPresets.length > 0
              ? legacyPkg.innerPelmenPresets[idx % legacyPkg.innerPelmenPresets.length]
              : undefined;
            const chocoPreset = legacyPkg.innerChocolatePresets && legacyPkg.innerChocolatePresets.length > 0
              ? legacyPkg.innerChocolatePresets[idx % legacyPkg.innerChocolatePresets.length]
              : undefined;
            const innerTargetId = legacyPkg.innerItemId || origPkgId;
            const producePreset = legacyPkg.innerProduceOverrides
              ? buildProduceAttributes(
                  LEGACY_PRODUCE_PRESETS[innerTargetId]?.speciesId || innerTargetId,
                  {
                    ...(LEGACY_PRODUCE_PRESETS[innerTargetId]?.overrides || {}),
                    ...legacyPkg.innerProduceOverrides
                  }
                )
              : undefined;
            return {
              itemId: innerTargetId,
              ...(preset ? { gummyAttributes: preset } : {}),
              ...(pelmenPreset ? { pelmenAttributes: pelmenPreset } : {}),
              ...(chocoPreset ? { chocolateAttributes: chocoPreset } : {}),
              ...(producePreset ? { produceAttributes: producePreset } : {})
            };
          });
          effectiveItem = {
            ...effectiveItem,
            itemId: legacyPkg.containerId,
            labelColor: legacyPkg.labelColor || effectiveItem?.labelColor,
            containerTintColor: legacyPkg.containerTintColor || effectiveItem?.containerTintColor,
            contents: previewContents
          };
        }
      } else if (isJarCanOrBottleContainer(effectiveId)) {
        const existingVis = effectiveItem?.containerVisuals || effectiveItem?.fluidStorage?.containerVisuals;
        if (!existingVis) {
          const visuals = resolveContainerVisualAttributes(
            effectiveId,
            effectiveItem?.fluidStorage?.liquidId,
            effectiveItem?.fluidStorage?.attributes,
            effectiveItem?.originalCatalogId
          );
          effectiveItem = {
            ...effectiveItem,
            itemId: effectiveId,
            containerVisuals: visuals
          };
        }
      }
    }

    const customRender = ITEM_CATALOG[effectiveId]?.render2D;
    const renderResolvedModel = (targetCtx: CanvasRenderingContext2D) => {
      let drawn = false;
      if (customRender) {
        customRender(targetCtx, effectiveItem);
        drawn = true;
      } else {
        const prodAttrs = effectiveItem?.produceAttributes;
        const meatAttrs = effectiveItem?.meatAttributes;
        const resolvedProdModel = prodAttrs ? resolveProduceModelKey(prodAttrs) : null;
        if (resolvedProdModel === 'apple_core' || resolvedProdModel === 'banana_peel') {
          drawn = drawLeftoverItem(targetCtx, resolvedProdModel);
        } else if (
          effectiveId === 'plant_branch' ||
          (prodAttrs && (prodAttrs.cutForm !== 'whole' || resolvedProdModel !== effectiveId))
        ) {
          drawn = drawProduceAndMushroomItem(targetCtx, effectiveId, effectiveItem);
        } else if (effectiveId === 'dough' || effectiveItem?.doughAttributes) {
          drawn = drawDoughItem(targetCtx, effectiveItem);
        } else if (effectiveId === 'rolling_pin' || effectiveItem?.rollingPinAttributes) {
          drawn = drawRollingPinItem(targetCtx, effectiveItem);
        } else if (
          meatAttrs &&
          meatAttrs.cutForm !== 'whole' &&
          !(meatAttrs.cutForm === 'minced' && effectiveId.includes('minced')) &&
          !(meatAttrs.cutForm === 'steak' && effectiveId.endsWith('_steak') && meatAttrs.remainingFraction >= 0.99)
        ) {
          drawn = drawMeatCutForm(targetCtx, meatAttrs);
        }
        if (!drawn) {
          drawn =
            drawWeaponOrAmmoItem(targetCtx, effectiveId, effectiveItem) ||
            drawPaperPackagingItem(targetCtx, effectiveId, effectiveItem) ||
            drawCandyPackagingItem(targetCtx, effectiveId, effectiveItem) ||
            drawChocolatePackagingItem(targetCtx, effectiveId, effectiveItem) ||
            drawCulinaryDishItem(targetCtx, effectiveId, effectiveItem) ||
            drawGearToolItem(targetCtx, effectiveId, effectiveItem) ||
            drawSmartphoneItem(targetCtx, effectiveId, effectiveItem) ||
            drawHardwareComponentItem(targetCtx, effectiveId, effectiveItem) ||
            drawFoodItem(targetCtx, effectiveId, effectiveItem) ||
            drawDrinkItem(targetCtx, effectiveId, effectiveItem) ||
            drawMedicalItem(targetCtx, effectiveId) ||
            drawFurnitureItem(targetCtx, effectiveId) ||
            drawKitchenAndValuableItem(targetCtx, effectiveId, effectiveItem) ||
            drawClothingItem(targetCtx, effectiveId) ||
            drawMeatAndPoultryItem(targetCtx, effectiveId) ||
            drawFishAndSeafoodItem(targetCtx, effectiveId) ||
            drawProduceAndMushroomItem(targetCtx, effectiveId, effectiveItem) ||
            drawPantryAndDairyItem(targetCtx, effectiveId) ||
            drawLeftoverItem(targetCtx, effectiveId);
        }
      }

      if (!drawn) {
        drawUncataloguedItem(targetCtx, effectiveId, effectiveItem);
      }
    };

    // Procedural dynamic visual state (cooking/browning/charring, wet/soapy/soaked tint, thermal glow, frost & steam)
    if (effectiveItem && !rawCatalogOnly && hasActiveItemVisualState(effectiveItem, isInner)) {
      const poolDepth = Math.max(0, currentRenderDepth - 1);
      drawItemWithDynamicState(ctx, effectiveItem, 8.5, renderResolvedModel, isInner, poolDepth);
    } else {
      renderResolvedModel(ctx);
    }
  } finally {
    ctx.restore();
    currentRenderDepth--;
  }
}
