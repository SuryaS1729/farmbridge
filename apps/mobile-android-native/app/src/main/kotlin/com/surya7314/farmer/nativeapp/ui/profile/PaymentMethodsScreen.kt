package com.surya7314.farmer.nativeapp.ui.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.IfscBranch
import com.surya7314.farmer.nativeapp.data.MaskedBankAccount
import com.surya7314.farmer.nativeapp.data.NewBankDetailsRequest
import com.surya7314.farmer.nativeapp.domain.BankAccountDraft
import com.surya7314.farmer.nativeapp.domain.IFSC_REGEX
import com.surya7314.farmer.nativeapp.domain.QuoteErrorKey
import com.surya7314.farmer.nativeapp.domain.validateBankAccountDraft
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeInputField
import com.surya7314.farmer.nativeapp.ui.components.FormErrorBanner
import com.surya7314.farmer.nativeapp.ui.quote.QuoteUiState
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentMethodsRoute(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  onBack: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val scope = rememberCoroutineScope()
  val colors = FarmbridgeThemeTokens.colors
  val lifecycleOwner = LocalLifecycleOwner.current

  var busyKey by remember { mutableStateOf<String?>(null) }
  var listError by remember { mutableStateOf<String?>(null) }
  var revealedNumbers by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
  var revealingId by remember { mutableStateOf<String?>(null) }

  var editingId by remember { mutableStateOf<String?>(null) }
  var editingSaved by remember { mutableStateOf<MaskedBankAccount?>(null) }
  var editingDraft by remember { mutableStateOf(BankAccountDraft()) }
  var sheetOpen by remember { mutableStateOf(false) }
  var sheetError by remember { mutableStateOf<String?>(null) }
  var fieldErrors by remember { mutableStateOf<Map<QuoteErrorKey, String>>(emptyMap()) }
  var removeTarget by remember { mutableStateOf<MaskedBankAccount?>(null) }

  // Clear revealed full account numbers and draft digits whenever app leaves foreground.
  DisposableEffect(lifecycleOwner) {
    val observer = LifecycleEventObserver { _, event ->
      if (event == Lifecycle.Event.ON_STOP) {
        revealedNumbers = emptyMap()
        editingDraft = editingDraft.copy(accountNumber = "", confirmAccountNumber = "")
      }
    }
    lifecycleOwner.lifecycle.addObserver(observer)
    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
  }

  LaunchedEffect(Unit) {
    dataStore.refreshBankAccounts()
  }

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  val accounts = snapshot.bankAccounts
  val isInitialLoading = !snapshot.bankAccountsLoaded && snapshot.bankAccountsError == null

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(colors.background)
      .verticalScroll(rememberScrollState())
      .statusBarsPadding()
      .navigationBarsPadding()
      .padding(horizontal = Space.Page, vertical = Space.Four),
    verticalArrangement = Arrangement.spacedBy(Space.Five),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Go back", tint = colors.text)
      }
      Text(
        "${accounts.size} / ${QuoteUiState.MAX_BANK_ACCOUNTS}",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )
    }

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text("Payment methods", style = FarmbridgeTextStyles.Display, color = colors.text)
      Text(
        "Choose one of these when you send a quote. We pay you there once your cocoa is collected and checked.",
        style = FarmbridgeTextStyles.Body,
        color = colors.textSecondary,
      )
    }

    when {
      isInitialLoading -> CircularProgressIndicator(color = colors.accent)

      snapshot.bankAccountsError != null && !snapshot.bankAccountsLoaded -> {
        FarmbridgeCard(verticalSpacing = Space.Three) {
          Text(snapshot.bankAccountsError!!, style = FarmbridgeTextStyles.Body, color = colors.textSecondary)
          FarmbridgeButton(
            label = "Try again",
            outline = true,
            onClick = { scope.launch { dataStore.refreshBankAccounts() } },
          )
        }
      }

      else -> {
        Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
          Text("SAVED BANK ACCOUNTS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)

          if (accounts.isEmpty()) {
            FarmbridgeCard {
              Text(
                "No bank accounts yet. Add one here, or add it on your next quote and we'll save it.",
                style = FarmbridgeTextStyles.Body,
                color = colors.textSecondary,
              )
            }
          } else {
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(Radius.Card),
              color = colors.backgroundElement,
              border = BorderStroke(Space.Hairline, colors.border),
            ) {
              Column {
                accounts.forEachIndexed { index, account ->
                  val revealed = revealedNumbers[account.id]
                  Row(
                    modifier = Modifier
                      .fillMaxWidth()
                      .padding(Space.Four),
                    horizontalArrangement = Arrangement.spacedBy(Space.Three),
                    verticalAlignment = Alignment.Top,
                  ) {
                    Icon(
                      imageVector = FarmbridgeIcons.AccountBalance,
                      contentDescription = null,
                      tint = colors.text,
                      modifier = Modifier.size(22.dp),
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.One)) {
                      Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                      ) {
                        Text(account.label, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
                        if (account.isDefault) {
                          Text("DEFAULT", style = FarmbridgeTextStyles.Label, color = colors.accent)
                        }
                      }
                      Text(account.accountHolderName, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)

                      Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(Space.Three),
                      ) {
                        Text(
                          text = revealed ?: "XXXX ${account.accountNumberLast4}",
                          style = FarmbridgeTextStyles.SmallBold.copy(fontFamily = FontFamily.Monospace),
                          color = colors.text,
                        )
                        Text(
                          text = when {
                            revealingId == account.id -> "Loading…"
                            revealed != null -> "Hide"
                            else -> "Show"
                          },
                          style = FarmbridgeTextStyles.SmallBold,
                          color = colors.accent,
                          modifier = Modifier.clickable(enabled = revealingId == null) {
                            if (revealed != null) {
                              revealedNumbers = revealedNumbers - account.id
                            } else {
                              scope.launch {
                                revealingId = account.id
                                listError = null
                                try {
                                  val res = apiClient.revealBankAccount(account.id)
                                  revealedNumbers = revealedNumbers + (account.id to res.accountNumber)
                                } catch (e: FarmbridgeApiException) {
                                  listError = e.message
                                } finally {
                                  revealingId = null
                                }
                              }
                            }
                          },
                        )
                      }

                      val bankAndIfsc = listOfNotNull(account.bankName?.takeIf { it.isNotBlank() }, account.ifsc)
                        .joinToString(" · ")
                      Text(bankAndIfsc, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
                      if (!account.upiId.isNullOrBlank()) {
                        Text("UPI ${account.upiId}", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
                      }

                      Row(
                        horizontalArrangement = Arrangement.spacedBy(Space.Four),
                        modifier = Modifier.padding(top = Space.Two),
                      ) {
                        Text(
                          text = "EDIT",
                          style = FarmbridgeTextStyles.SmallBold,
                          color = colors.accent,
                          modifier = Modifier.clickable(enabled = busyKey == null) {
                            listError = null
                            sheetError = null
                            fieldErrors = emptyMap()
                            editingId = account.id
                            editingSaved = account
                            editingDraft = BankAccountDraft(
                              label = account.label,
                              accountHolderName = account.accountHolderName,
                              accountNumber = "",
                              confirmAccountNumber = "",
                              ifsc = account.ifsc,
                              upiId = account.upiId.orEmpty(),
                            )
                            sheetOpen = true
                          },
                        )
                        if (!account.isDefault) {
                          Text(
                            text = if (busyKey == "default:${account.id}") "SAVING…" else "MAKE DEFAULT",
                            style = FarmbridgeTextStyles.SmallBold,
                            color = colors.accent,
                            modifier = Modifier.clickable(enabled = busyKey == null) {
                              scope.launch {
                                busyKey = "default:${account.id}"
                                listError = null
                                try {
                                  apiClient.setDefaultBankAccount(account.id)
                                  dataStore.refreshBankAccounts()
                                } catch (e: FarmbridgeApiException) {
                                  listError = e.message
                                } finally {
                                  busyKey = null
                                }
                              }
                            },
                          )
                        }
                        Text(
                          text = if (busyKey == "remove:${account.id}") "REMOVING…" else "REMOVE",
                          style = FarmbridgeTextStyles.SmallBold,
                          color = colors.danger,
                          modifier = Modifier.clickable(enabled = busyKey == null) {
                            removeTarget = account
                          },
                        )
                      }
                    }
                  }
                  if (index < accounts.lastIndex) {
                    HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
                  }
                }
              }
            }
          }

          if (accounts.size < QuoteUiState.MAX_BANK_ACCOUNTS) {
            FarmbridgeButton(
              label = "+ Add bank account",
              outline = true,
              enabled = busyKey == null,
              onClick = {
                listError = null
                sheetError = null
                fieldErrors = emptyMap()
                editingId = "new"
                editingSaved = null
                editingDraft = BankAccountDraft()
                sheetOpen = true
              },
            )
          }

          FormErrorBanner(message = listError)
        }
      }
    }
  }

  if (sheetOpen) {
    val isSavingSheet = busyKey == "save"
    var hideNumber by remember { mutableStateOf(true) }
    var ifscBranch by remember { mutableStateOf<IfscBranch?>(null) }
    var ifscHint by remember { mutableStateOf("11 characters, printed on your passbook or cheque.") }

    LaunchedEffect(editingDraft.ifsc) {
      val code = editingDraft.ifsc
      if (!IFSC_REGEX.matches(code)) {
        ifscBranch = null
        ifscHint = "11 characters, printed on your passbook or cheque."
        return@LaunchedEffect
      }
      if (editingSaved?.ifsc == code && !editingSaved?.bankName.isNullOrBlank() && !editingSaved?.branchName.isNullOrBlank()) {
        ifscBranch = IfscBranch(editingSaved!!.bankName!!, editingSaved!!.branchName!!)
        ifscHint = "${editingSaved!!.bankName}, ${editingSaved!!.branchName}"
        return@LaunchedEffect
      }
      ifscHint = "Finding your branch…"
      runCatching { apiClient.lookupIfsc(code) }
        .onSuccess { found ->
          ifscBranch = found
          ifscHint = if (found != null) "${found.bank}, ${found.branch}"
          else "We couldn't find this IFSC. Check it on your passbook."
        }
        .onFailure {
          ifscBranch = null
          ifscHint = "Couldn't look up this IFSC right now — you can still save."
        }
    }

    ModalBottomSheet(
      onDismissRequest = {
        if (!isSavingSheet) {
          editingDraft = editingDraft.copy(accountNumber = "", confirmAccountNumber = "")
          sheetOpen = false
        }
      },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .navigationBarsPadding()
          .imePadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
          Text(
            text = if (editingId == "new") "Add bank account" else "Edit bank account",
            style = FarmbridgeTextStyles.Heading,
            color = colors.text,
          )
          Text(
            text = "Check your account number and IFSC against your passbook.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }

        FarmbridgeInputField(
          label = "NAME FOR THIS ACCOUNT",
          value = editingDraft.label,
          onValueChange = {
            editingDraft = editingDraft.copy(label = it.take(40))
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_LABEL
          },
          placeholder = "e.g. SBI savings",
          error = fieldErrors[QuoteErrorKey.BANK_LABEL],
          enabled = !isSavingSheet,
          keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
        )
        FarmbridgeInputField(
          label = "ACCOUNT HOLDER NAME",
          value = editingDraft.accountHolderName,
          onValueChange = {
            editingDraft = editingDraft.copy(accountHolderName = it.take(100))
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_HOLDER_NAME
          },
          placeholder = "As printed on your passbook",
          error = fieldErrors[QuoteErrorKey.BANK_HOLDER_NAME],
          enabled = !isSavingSheet,
          keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
        )
        FarmbridgeInputField(
          label = "ACCOUNT NUMBER",
          value = editingDraft.accountNumber,
          onValueChange = {
            editingDraft = editingDraft.copy(accountNumber = it.filter { ch -> ch.isDigit() }.take(18))
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_ACCOUNT_NUMBER
          },
          placeholder = "000123456789",
          hint = editingSaved?.let { "Type the full number. The saved one ends in ${it.accountNumberLast4}." },
          error = fieldErrors[QuoteErrorKey.BANK_ACCOUNT_NUMBER],
          enabled = !isSavingSheet,
          visualTransformation = if (hideNumber) PasswordVisualTransformation() else VisualTransformation.None,
          accessory = {
            Text(
              text = if (hideNumber) "Show" else "Hide",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
              modifier = Modifier.clickable { hideNumber = !hideNumber },
            )
          },
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Next),
        )
        FarmbridgeInputField(
          label = "TYPE ACCOUNT NUMBER AGAIN",
          value = editingDraft.confirmAccountNumber,
          onValueChange = {
            editingDraft = editingDraft.copy(confirmAccountNumber = it.filter { ch -> ch.isDigit() }.take(18))
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER
          },
          placeholder = "Same number again",
          error = fieldErrors[QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER],
          enabled = !isSavingSheet,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
        )
        FarmbridgeInputField(
          label = "IFSC",
          value = editingDraft.ifsc,
          onValueChange = {
            val cleaned = it.uppercase().filter { ch -> ch in 'A'..'Z' || ch in '0'..'9' }.take(11)
            editingDraft = editingDraft.copy(ifsc = cleaned)
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_IFSC
          },
          placeholder = "SBIN0001234",
          hint = ifscHint,
          error = fieldErrors[QuoteErrorKey.BANK_IFSC],
          enabled = !isSavingSheet,
          keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Next),
        )
        FarmbridgeInputField(
          label = "UPI ID (OPTIONAL)",
          value = editingDraft.upiId,
          onValueChange = {
            editingDraft = editingDraft.copy(upiId = it)
            fieldErrors = fieldErrors - QuoteErrorKey.BANK_UPI_ID
          },
          placeholder = "9876543210@ybl",
          hint = "Find it in PhonePe, Google Pay or Paytm under your profile.",
          error = fieldErrors[QuoteErrorKey.BANK_UPI_ID],
          enabled = !isSavingSheet,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
        )

        FormErrorBanner(message = sheetError)

        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          FarmbridgeButton(
            label = "Cancel",
            outline = true,
            enabled = !isSavingSheet,
            onClick = {
              editingDraft = editingDraft.copy(accountNumber = "", confirmAccountNumber = "")
              sheetOpen = false
            },
            modifier = Modifier.weight(1f),
          )
          FarmbridgeButton(
            label = "Save account",
            loading = isSavingSheet,
            onClick = {
              val problems = validateBankAccountDraft(editingDraft)
              fieldErrors = problems
              if (problems.isNotEmpty()) return@FarmbridgeButton
              val req = NewBankDetailsRequest(
                label = editingDraft.label.trim(),
                accountHolderName = editingDraft.accountHolderName.trim(),
                accountNumber = editingDraft.accountNumber.trim(),
                ifsc = editingDraft.ifsc.trim(),
                bankName = ifscBranch?.bank?.trim()?.take(100),
                branchName = ifscBranch?.branch?.trim()?.take(100),
                upiId = editingDraft.upiId.trim().ifEmpty { null },
              )
              scope.launch {
                busyKey = "save"
                sheetError = null
                try {
                  if (editingId == "new") apiClient.createBankAccount(req)
                  else apiClient.updateBankAccount(editingId!!, req)
                  dataStore.refreshBankAccounts()
                  editingDraft = editingDraft.copy(accountNumber = "", confirmAccountNumber = "")
                  sheetOpen = false
                } catch (e: FarmbridgeApiException) {
                  sheetError = e.message
                } finally {
                  busyKey = null
                }
              }
            },
            modifier = Modifier.weight(1f),
          )
        }
      }
    }
  }

  val pendingRemove = removeTarget
  if (pendingRemove != null) {
    AlertDialog(
      onDismissRequest = { removeTarget = null },
      containerColor = colors.backgroundElement,
      titleContentColor = colors.text,
      textContentColor = colors.textSecondary,
      title = { Text("Remove \"${pendingRemove.label}\"?", style = FarmbridgeTextStyles.Subtitle) },
      text = {
        Text(
          "Deals already paid into it keep a record of where the money went.",
          style = FarmbridgeTextStyles.Body,
        )
      },
      confirmButton = {
        TextButton(
          onClick = {
            removeTarget = null
            scope.launch {
              busyKey = "remove:${pendingRemove.id}"
              listError = null
              try {
                apiClient.removeBankAccount(pendingRemove.id)
                dataStore.refreshBankAccounts()
              } catch (e: FarmbridgeApiException) {
                listError = e.message
              } finally {
                busyKey = null
              }
            }
          },
        ) {
          Text("Remove", color = colors.danger, style = FarmbridgeTextStyles.SmallBold)
        }
      },
      dismissButton = {
        TextButton(onClick = { removeTarget = null }) {
          Text("Cancel", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
        }
      },
    )
  }
}
