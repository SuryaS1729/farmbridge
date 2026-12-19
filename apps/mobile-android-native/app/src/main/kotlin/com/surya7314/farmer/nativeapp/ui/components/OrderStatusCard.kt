package com.surya7314.farmer.nativeapp.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.surya7314.farmer.nativeapp.domain.ORDER_STEP_LABELS
import com.surya7314.farmer.nativeapp.domain.OrderAction
import com.surya7314.farmer.nativeapp.domain.OrderPickupHandoff
import com.surya7314.farmer.nativeapp.domain.OrderStage
import com.surya7314.farmer.nativeapp.domain.OrderStatus
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import com.surya7314.farmer.nativeapp.ui.theme.farmbridgeSharedBounds

@Composable
fun OrderStatusCarousel(
  orders: List<OrderStatus>,
  actionDisabled: Boolean,
  onOpenDeal: (String) -> Unit,
  onEditQuote: (String) -> Unit,
  onNewQuote: () -> Unit,
  modifier: Modifier = Modifier,
) {
  if (orders.isEmpty()) return
  if (orders.size == 1) {
    OrderStatusCard(
      status = orders.first(),
      actionDisabled = actionDisabled,
      onOpenDeal = onOpenDeal,
      onEditQuote = onEditQuote,
      onNewQuote = onNewQuote,
      modifier = modifier,
    )
    return
  }

  val pagerState = rememberPagerState(pageCount = { orders.size })
  val colors = FarmbridgeThemeTokens.colors

  Column(
    modifier = modifier.fillMaxWidth(),
    verticalArrangement = Arrangement.spacedBy(Space.Three),
  ) {
    HorizontalPager(
      state = pagerState,
      contentPadding = PaddingValues(end = 16.dp),
      pageSpacing = Space.Three,
      verticalAlignment = Alignment.Top,
      modifier = Modifier.fillMaxWidth(),
    ) { page ->
      OrderStatusCard(
        status = orders[page],
        actionDisabled = actionDisabled,
        onOpenDeal = onOpenDeal,
        onEditQuote = onEditQuote,
        onNewQuote = onNewQuote,
      )
    }

    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      repeat(orders.size) { idx ->
        val selected = pagerState.currentPage == idx
        val pillWidth by animateDpAsState(
          targetValue = if (selected) 20.dp else 7.dp,
          animationSpec = spring(stiffness = 450f),
          label = "pager_dot_$idx",
        )
        Box(
          modifier = Modifier
            .height(7.dp)
            .width(pillWidth)
            .clip(CircleShape)
            .background(if (selected) colors.accent else colors.border),
        )
      }
    }
  }
}

@Composable
fun OrderStatusCard(
  status: OrderStatus,
  actionDisabled: Boolean = false,
  onOpenDeal: (String) -> Unit,
  onEditQuote: (String) -> Unit,
  onNewQuote: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val isDanger = status.stage == OrderStage.NEEDS_REVISION || status.stage == OrderStage.CANCELLED
  val isWarning = status.stage == OrderStage.PICKUP_OVERDUE || status.stage == OrderStage.NEEDS_ADDRESS
  val accentColor = when {
    isDanger -> colors.danger
    isWarning -> colors.warning
    else -> colors.accent
  }

  Surface(
    modifier = modifier
      .fillMaxWidth()
      .then(
        if (status.dealId != null) {
          Modifier
            .farmbridgeSharedBounds("deal_card_${status.dealId}")
            .clickable { onOpenDeal(status.dealId) }
        } else {
          Modifier
        },
      ),
    shape = RoundedCornerShape(Radius.Card),
    color = colors.backgroundElement,
    border = BorderStroke(
      width = if (status.pickupHandoff != null && !status.pickupHandoff.verified) 1.5.dp else Space.Hairline,
      color = if (status.pickupHandoff != null && !status.pickupHandoff.verified) colors.accent else colors.border,
    ),
  ) {
    Column(
      modifier = Modifier.padding(Space.Five),
      verticalArrangement = Arrangement.spacedBy(Space.Three),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = status.eyebrow,
          style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
          color = accentColor,
        )
        if (!status.datePill.isNullOrBlank()) {
          Surface(
            shape = RoundedCornerShape(999.dp),
            color = colors.accentSoft,
          ) {
            Text(
              text = status.datePill,
              style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.SemiBold),
              color = colors.text,
              modifier = Modifier.padding(horizontal = Space.Two, vertical = 3.dp),
            )
          }
        } else if (status.dealId != null) {
          Icon(
            imageVector = FarmbridgeIcons.ChevronRight,
            contentDescription = "Open deal details",
            tint = colors.textSecondary,
            modifier = Modifier.size(18.dp),
          )
        }
      }

      Text(
        text = status.headline,
        style = FarmbridgeTextStyles.Heading,
        color = colors.text,
      )

      if (status.step > 0) {
        OrderStepTracker(currentStep = status.step)
      }

      if (status.pickupHandoff != null) {
        PickupHandoffStrip(handoff = status.pickupHandoff)
      }

      if (!status.terms.isNullOrBlank() || status.total != null) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.Control))
            .background(colors.backgroundSubtle)
            .padding(horizontal = Space.Three, vertical = Space.Three),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (status.total != null) {
              Text(
                text = status.total.label.uppercase(),
                style = FarmbridgeTextStyles.Label,
                color = colors.textSecondary,
              )
            }
            if (!status.terms.isNullOrBlank()) {
              Text(
                text = status.terms,
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
              )
            }
          }
          if (status.total != null) {
            Text(
              text = status.total.value,
              style = FarmbridgeTextStyles.Figure.copy(fontWeight = FontWeight.Bold),
              color = colors.text,
            )
          }
        }
      }

      if (status.message.isNotBlank()) {
        Text(
          text = status.message,
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }

      when (val action = status.action) {
        is OrderAction.EditQuote -> FarmbridgeButton(
          label = action.label,
          outline = !action.primary,
          enabled = !actionDisabled,
          onClick = { onEditQuote(action.offerId) },
        )

        is OrderAction.NewQuote -> FarmbridgeButton(
          label = action.label,
          outline = !action.primary,
          enabled = !actionDisabled,
          onClick = onNewQuote,
        )

        is OrderAction.OpenDeal -> FarmbridgeButton(
          label = action.label,
          outline = !action.primary,
          onClick = { onOpenDeal(action.dealId) },
        )

        null -> Unit
      }
    }
  }
}

@Composable
private fun OrderStepTracker(currentStep: Int) {
  val colors = FarmbridgeThemeTokens.colors
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
      ORDER_STEP_LABELS.forEachIndexed { index, _ ->
        val stepNumber = index + 1
        val done = stepNumber < currentStep
        val active = stepNumber == currentStep
        val barColor = when {
          done -> colors.progress
          active -> colors.accent
          else -> colors.border.copy(alpha = 0.55f)
        }
        Box(
          modifier = Modifier
            .weight(1f)
            .height(5.dp)
            .clip(CircleShape)
            .background(barColor),
        )
      }
    }
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
    ) {
      ORDER_STEP_LABELS.forEachIndexed { index, label ->
        val stepNumber = index + 1
        val highlighted = stepNumber <= currentStep
        Text(
          text = label,
          style = FarmbridgeTextStyles.Label.copy(
            fontSize = 10.sp,
            letterSpacing = 0.2.sp,
            fontWeight = if (stepNumber == currentStep) FontWeight.Bold else FontWeight.Medium,
          ),
          color = if (highlighted) colors.text else colors.textSecondary.copy(alpha = 0.7f),
          maxLines = 1,
        )
      }
    }
  }
}

@Composable
private fun PickupHandoffStrip(handoff: OrderPickupHandoff) {
  val colors = FarmbridgeThemeTokens.colors
  val context = LocalContext.current

  Column(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(Radius.Control))
      .background(if (handoff.verified) colors.accentCard else colors.backgroundSubtle)
      .border(Space.Hairline, colors.border, RoundedCornerShape(Radius.Control))
      .padding(Space.Three),
    verticalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Row(
        modifier = Modifier.weight(1f),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        Icon(
          imageVector = FarmbridgeIcons.LocalShipping,
          contentDescription = null,
          tint = colors.accent,
          modifier = Modifier.size(18.dp),
        )
        Column {
          Text(
            text = handoff.driverName,
            style = FarmbridgeTextStyles.SmallBold,
            color = colors.text,
          )
          if (!handoff.vehicleNumber.isNullOrBlank()) {
            Text(
              text = handoff.vehicleNumber,
              style = FarmbridgeTextStyles.Label,
              color = colors.textSecondary,
            )
          }
        }
      }

      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.accentSoft,
        border = BorderStroke(1.dp, colors.accent),
        modifier = Modifier.clickable {
          val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:${handoff.driverPhoneNumber}"))
          runCatching { context.startActivity(intent) }
        },
      ) {
        Row(
          modifier = Modifier.padding(horizontal = Space.Three, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          Icon(
            imageVector = Icons.Filled.Call,
            contentDescription = "Call driver",
            tint = colors.accent,
            modifier = Modifier.size(15.dp),
          )
          Text(
            text = "Call",
            style = FarmbridgeTextStyles.SmallBold,
            color = colors.accent,
          )
        }
      }
    }

    if (handoff.verified) {
      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        Icon(
          imageVector = Icons.Filled.Check,
          contentDescription = null,
          tint = colors.accent,
          modifier = Modifier.size(16.dp),
        )
        Text(
          text = "Pickup code verified with ${handoff.driverName}",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.accent,
        )
      }
    } else if (!handoff.code.isNullOrBlank()) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = "PICKUP CODE",
          style = FarmbridgeTextStyles.Label,
          color = colors.textSecondary,
        )
        Text(
          text = handoff.code.toCharArray().joinToString(" "),
          style = FarmbridgeTextStyles.Heading.copy(
            fontFamily = FontFamily.Monospace,
            letterSpacing = 2.sp,
          ),
          color = colors.text,
        )
      }
    }
  }
}
