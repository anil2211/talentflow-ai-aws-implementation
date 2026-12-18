output "vpc_id" { value = module.network.vpc_id }
output "public_subnet_ids" { value = module.network.public_subnet_ids }
output "private_app_subnet_ids" { value = module.network.private_app_subnet_ids }
output "private_db_subnet_ids" { value = module.network.private_db_subnet_ids }
output "resume_bucket_name" { value = module.storage.resume_bucket_name }
output "resume_bucket_arn" { value = module.storage.resume_bucket_arn }
