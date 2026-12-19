package com.surya7314.farmer.nativeapp.ui.explore

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space

private data class LearningArea(
  val number: String,
  val title: String,
  val description: String,
  val topics: List<String>,
)

private val LEARNING_AREAS = listOf(
  LearningArea(
    number = "01",
    title = "Crop advisory",
    description = "Guidance for growing and caring for cocoa.",
    topics = listOf(
      "Cocoa farming practices",
      "Organic farming",
      "Model farming",
      "Manures & pesticides",
      "Farm traceability",
      "Farm certification",
    ),
  ),
  LearningArea(
    number = "02",
    title = "Post-harvest",
    description = "Steps that help improve cocoa bean quality.",
    topics = listOf(
      "Bean quality improvement",
      "Cocoa pod harvesting",
      "Fermentation",
      "Drying",
      "Grading",
      "Cleaning",
      "Storage",
    ),
  ),
)

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun ExploreTabScreen(
  bottomBarPadding: PaddingValues,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

  Scaffold(
    modifier = modifier
      .fillMaxSize()
      .nestedScroll(scrollBehavior.nestedScrollConnection),
    containerColor = colors.background,
    topBar = {
      LargeTopAppBar(
        title = {
          Text(
            text = "Cocoa, from pod to bean.",
            style = if (scrollBehavior.state.collapsedFraction > 0.5f) {
              FarmbridgeTextStyles.Subtitle
            } else {
              FarmbridgeTextStyles.Display
            },
            color = colors.text,
          )
        },
        actions = {
          Text(
            text = "LEARN · COCOA",
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
            modifier = Modifier.padding(end = Space.Four),
          )
        },
        scrollBehavior = scrollBehavior,
        colors = TopAppBarDefaults.topAppBarColors(
          containerColor = colors.background,
          scrolledContainerColor = colors.backgroundElement,
        ),
      )
    },
  ) { topBarPadding ->
    Column(
      modifier = Modifier
        .fillMaxSize()
        .verticalScroll(rememberScrollState())
        .padding(
          start = Space.Page,
          end = Space.Page,
          top = topBarPadding.calculateTopPadding() + Space.One,
          bottom = bottomBarPadding.calculateBottomPadding() + Space.Six,
        ),
      verticalArrangement = Arrangement.spacedBy(Space.Section),
    ) {
      Text(
        text = "Practical topics for growing cocoa and handling the harvest.",
        style = FarmbridgeTextStyles.Body,
        color = colors.textSecondary,
      )

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Text("LEARNING AREAS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
        Text("02 AREAS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      }

      LEARNING_AREAS.forEach { area ->
        FarmbridgeCard(contentPadding = Space.Five, verticalSpacing = Space.Three) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Text(
              text = area.number,
              style = FarmbridgeTextStyles.Figure.copy(fontWeight = FontWeight.Bold),
              color = colors.accent,
            )
            Text(
              text = "COCOA EDUCATION",
              style = FarmbridgeTextStyles.Label,
              color = colors.textSecondary,
            )
          }
          Text(
            text = area.title,
            style = FarmbridgeTextStyles.Heading,
            color = colors.text,
          )
          Text(
            text = area.description,
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
          FlowRow(
            horizontalArrangement = Arrangement.spacedBy(Space.Two),
            verticalArrangement = Arrangement.spacedBy(Space.Two),
          ) {
            area.topics.forEach { topic ->
              Surface(
                shape = RoundedCornerShape(Radius.Chip),
                color = colors.backgroundSubtle,
                border = BorderStroke(Space.Hairline, colors.border),
              ) {
                Text(
                  text = topic.uppercase(),
                  style = FarmbridgeTextStyles.Label,
                  color = colors.textSecondary,
                  modifier = Modifier.padding(horizontal = Space.Two, vertical = Space.One),
                )
              }
            }
          }
        }
      }
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun ExploreTabPreview() {
  FarmbridgeTheme(darkTheme = false) {
    ExploreTabScreen(bottomBarPadding = PaddingValues(bottom = 80.dp))
  }
}
