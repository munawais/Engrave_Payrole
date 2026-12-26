import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RegisterDto } from './dto/auth.dto';
import { DeleteWorkspaceDto, UpdateWorkspaceDto } from './dto/workspace.dto';

@Controller('admin/workspaces')
@UseGuards(JwtAuthGuard)
export class AdminWorkspacesController {
  constructor(private readonly auth: AuthService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Request() req) { return this.auth.listWorkspaces(req.user.id); }
  @Post()
  create(@Request() req, @Body() dto: RegisterDto) { return this.auth.register(dto, req.user.id); }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  details(@Request() req, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.getWorkspace(req.user.id, id);
  }
  @Patch(':id')
  update(@Request() req, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkspaceDto) {
    return this.auth.updateWorkspace(req.user.id, id, dto);
  }
  @Delete(':id')
  remove(@Request() req, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeleteWorkspaceDto) {
    return this.auth.deleteWorkspace(req.user.id, id, dto);
  }
}
