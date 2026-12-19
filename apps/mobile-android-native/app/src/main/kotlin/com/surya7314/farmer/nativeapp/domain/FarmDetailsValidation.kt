package com.surya7314.farmer.nativeapp.domain

private val ACRES_REGEX = Regex("^\\d{1,6}(?:\\.\\d{1,2})?$")
private val DIGITS_ONLY_REGEX = Regex("^\\d+$")

enum class FarmFieldKey {
  AADHAAR_NAME,
  VILLAGE,
  MANDAL,
  FARM_SIZE_ACRES,
  COCOA_TREE_COUNT,
}

data class FarmDetailsDraft(
  val aadhaarName: String = "",
  val village: String = "",
  val mandal: String = "",
  val farmSizeAcres: String = "",
  val cocoaTreeCount: String = "",
)

fun sanitizeAcresInput(text: String): String {
  val cleaned = text.filter { it.isDigit() || it == '.' }
  val firstDot = cleaned.indexOf('.')
  if (firstDot == -1) return cleaned.take(9)
  val whole = cleaned.substring(0, firstDot)
  val rest = cleaned.substring(firstDot + 1).replace(".", "")
  return "$whole.$rest".take(9)
}

fun validateFarmDetailsDraft(draft: FarmDetailsDraft): Map<FarmFieldKey, String> {
  val errors = linkedMapOf<FarmFieldKey, String>()
  if (draft.aadhaarName.trim().length < 2) {
    errors[FarmFieldKey.AADHAAR_NAME] = "Enter your name as on Aadhaar."
  }
  if (draft.village.trim().length < 2) {
    errors[FarmFieldKey.VILLAGE] = "Enter your village name."
  }
  if (draft.mandal.trim().length < 2) {
    errors[FarmFieldKey.MANDAL] = "Enter your mandal name."
  }
  val acres = draft.farmSizeAcres.trim()
  val acresVal = acres.toDoubleOrNull()
  if (!ACRES_REGEX.matches(acres) || acresVal == null || acresVal <= 0.0) {
    errors[FarmFieldKey.FARM_SIZE_ACRES] = "Enter the farm size in acres, for example 2.5."
  }
  val trees = draft.cocoaTreeCount.trim()
  val treeCount = trees.toLongOrNull()
  if (!DIGITS_ONLY_REGEX.matches(trees) || treeCount == null || treeCount <= 0L || treeCount > 10_000_000L) {
    errors[FarmFieldKey.COCOA_TREE_COUNT] = "Enter a valid number of cocoa trees."
  }
  return errors
}
