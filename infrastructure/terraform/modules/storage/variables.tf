variable "name" {
  type = string
}
variable "tags" {
  type    = map(string)
  default = {}
}
variable "noncurrent_version_expiration_days" {
  type    = number
  default = 90
}
