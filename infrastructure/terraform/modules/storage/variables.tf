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
variable "allowed_origins" {
  description = "Browser origins allowed to upload directly to the private resume bucket."
  type        = list(string)
  default     = ["http://localhost:5173"]
}
